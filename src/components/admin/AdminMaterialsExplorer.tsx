import React, { useState, useMemo, useCallback, useEffect, lazy, Suspense } from "react";
import {
  Search,
  X,
  FolderOpen,
  LayoutList,
  LayoutGrid,
  ChevronRight,
  ChevronLeft,
  Plus,
  FileText,
  PlayCircle,
  BookOpen,
  List,
  ExternalLink,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
  Eye,
  GripVertical,
  CheckSquare,
  Square,
  FolderInput,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Cloud,
  Radio,
  Copy,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  SlidersHorizontal,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  db,
  categoriesForDepartment,
  type Course,
  type Material,
  type Department,
  type MaterialCategory,
} from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { translateCourseName } from "@/lib/subject-translations";
import { yearLabel } from "@/lib/year-context";
import { safeFormatDate, normalizeLink } from "@/lib/utils";
import { ar, enUS } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import MaterialCard from "@/components/MaterialCard";
import { toast } from "sonner";
import {
  isInlineStreamUrl,
  isPlayableMediaUrl,
  isSharePointOrOneDriveUrl,
  isYouTubeUrl,
  isCloudinaryVideoUrl,
  parseCloudinaryVideo,
  uploadVideoToCloudinary,
} from "@/lib/cloudinary";

const PdfViewerModal = lazy(() => import("@/components/PdfViewerModal"));
const VideoViewerModal = lazy(() => import("@/components/VideoViewerModal"));

type ViewMode = "folders" | "compact" | "cards";
type MediaKindFilter = "all" | "files" | "videos" | "lists" | "references" | "assignments" | "uncategorized";
type SortMode = "custom" | "newest" | "oldest" | "alpha";
type FolderFilter = "all" | "nonempty" | "uncategorized" | "empty";

export interface AdminMaterialsExplorerProps {
  materials: Material[];
  courses: Course[];
  departments: Department[];
  categories: MaterialCategory[];
  canAddMaterials: boolean;
  canEdit: boolean;
  canDelete: boolean;
  isStrictAddOnly: boolean;
  showUploadPanel: boolean;
  onToggleUploadPanel: () => void;
  onQuickUploadForCourse: (courseId: string, categoryId?: string) => void;
  onArchive: (id: string) => Promise<void>;
  onUnarchive: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUpdate: () => Promise<void>;
}

function classifyMaterial(m: Material) {
  const safePdf = normalizeLink(m.pdf_url);
  const safeExt = normalizeLink(m.external_link);
  const hasYouTube =
    isYouTubeUrl(m.video_url) || isYouTubeUrl(safePdf) || isYouTubeUrl(safeExt);
  const hasCloudinary =
    isCloudinaryVideoUrl(m.video_url) || isCloudinaryVideoUrl(safePdf) || isCloudinaryVideoUrl(safeExt);
  const hasSharePoint =
    isSharePointOrOneDriveUrl(m.video_url) || isSharePointOrOneDriveUrl(safePdf);
  const hasPlayableVideo =
    Boolean(m.video_url) ||
    hasYouTube ||
    hasCloudinary ||
    hasSharePoint ||
    isPlayableMediaUrl(safePdf, m.pdf_display_name);
  const hasDocFile = Boolean(safePdf && !hasYouTube && !hasCloudinary && !hasSharePoint && !isPlayableMediaUrl(safePdf, m.pdf_display_name));

  return {
    safePdf,
    safeExt,
    hasYouTube,
    hasCloudinary,
    hasSharePoint,
    hasPlayableVideo,
    hasDocFile,
    primaryVideoUrl:
      (m.video_url && normalizeLink(m.video_url)) ||
      (safePdf && (isInlineStreamUrl(safePdf) || isPlayableMediaUrl(safePdf, m.pdf_display_name) || isSharePointOrOneDriveUrl(safePdf)) ? safePdf : null) ||
      (safeExt && isInlineStreamUrl(safeExt) ? safeExt : null),
  };
}

// ─── Sortable wrapper for full MaterialCard ───
function SortableCardWrapper({
  material,
  index,
  canDelete,
  canEdit,
  onArchive,
  onUnarchive,
  onDelete,
  onUpdate,
  categories,
  courses,
}: {
  material: Material;
  index: number;
  canDelete: boolean;
  canEdit: boolean;
  onArchive?: (id: string) => void;
  onUnarchive?: (id: string) => void;
  onDelete?: (id: string) => void;
  onUpdate: () => void;
  categories: MaterialCategory[];
  courses: Course[];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: material.id,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
    zIndex: isDragging ? 50 : undefined,
    position: "relative",
  };
  return (
    <div ref={setNodeRef}>
      <MaterialCard
        material={material}
        index={index}
        isAdmin
        showDelete={canDelete}
        showEdit={canEdit}
        onArchive={canDelete ? onArchive : undefined}
        onUnarchive={canDelete ? onUnarchive : undefined}
        onDelete={canDelete ? onDelete : undefined}
        onUpdate={onUpdate}
        categories={categories}
        courses={courses}
        dragHandleListeners={listeners}
        dragHandleAttributes={attributes}
        style={style}
      />
    </div>
  );
}

// ─── Sortable Compact Row ───
function CompactMaterialRow({
  material,
  course,
  category,
  showCourseBadge,
  showCategoryBadge,
  selected,
  onToggleSelect,
  canEdit,
  canDelete,
  canReorder,
  isFirst,
  isLast,
  onMoveStep,
  onPreview,
  onEdit,
  onArchive,
  onUnarchive,
  onDelete,
  lang,
}: {
  material: Material;
  course?: Course;
  category?: MaterialCategory;
  showCourseBadge: boolean;
  showCategoryBadge: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  canEdit: boolean;
  canDelete: boolean;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveStep?: (id: string, delta: -1 | 1) => void;
  onPreview: (m: Material) => void;
  onEdit: (m: Material) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onDelete: (id: string) => void;
  lang: "ar" | "en";
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: material.id,
    disabled: !canReorder,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : undefined,
    zIndex: isDragging ? 40 : undefined,
  };

  const info = useMemo(() => classifyMaterial(material), [material]);
  const isAr = lang === "ar";
  const locale = isAr ? ar : enUS;
  const dateStr = safeFormatDate(material.created_at, "d MMM", { locale });

  const canPreview = Boolean(info.primaryVideoUrl || info.safePdf || info.safeExt);

  // Pick crisp icon + tint based on media kind
  let IconEl = FileText;
  let iconBg = "bg-blue-500/12 text-blue-600 dark:text-blue-400";
  let kindBadge: { label: string; cls: string } | null = null;

  if (material.is_list) {
    IconEl = List;
    iconBg = "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400";
    kindBadge = {
      label: isAr ? "قائمة" : "List",
      cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    };
  } else if (info.hasYouTube) {
    IconEl = PlayCircle;
    iconBg = "bg-red-500/12 text-red-600 dark:text-red-400";
    kindBadge = { label: "YouTube", cls: "bg-red-500/12 text-red-600 dark:text-red-400" };
  } else if (info.hasCloudinary) {
    IconEl = Cloud;
    iconBg = "bg-indigo-500/12 text-indigo-600 dark:text-indigo-400";
    kindBadge = { label: "Cloudinary", cls: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-400" };
  } else if (info.hasSharePoint) {
    IconEl = PlayCircle;
    iconBg = "bg-sky-500/12 text-sky-600 dark:text-sky-400";
    kindBadge = { label: "Teams", cls: "bg-sky-500/12 text-sky-600 dark:text-sky-400" };
  } else if (info.hasPlayableVideo && !info.hasDocFile) {
    IconEl = PlayCircle;
    iconBg = "bg-purple-500/12 text-purple-600 dark:text-purple-400";
    kindBadge = { label: isAr ? "فيديو" : "Video", cls: "bg-purple-500/12 text-purple-600 dark:text-purple-400" };
  } else if (material.is_reference) {
    IconEl = BookOpen;
    iconBg = "bg-amber-500/12 text-amber-600 dark:text-amber-400";
  } else if (!info.hasDocFile && info.safeExt) {
    IconEl = ExternalLink;
    iconBg = "bg-teal-500/12 text-teal-600 dark:text-teal-400";
    kindBadge = { label: isAr ? "رابط" : "Link", cls: "bg-teal-500/12 text-teal-600 dark:text-teal-400" };
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-all ${
        selected
          ? "bg-primary/[0.08] border-primary/40 shadow-sm"
          : "bg-card/80 hover:bg-secondary/50 border-border/60"
      }`}
    >
      {/* Drag Handle */}
      {canReorder && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          title={isAr ? "اسحب لإعادة الترتيب" : "Drag to reorder"}
          className="p-1 text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing shrink-0 touch-none"
        >
          <GripVertical className="w-4 h-4" />
        </button>
      )}

      {/* Multi-select checkbox */}
      {(canEdit || canDelete) && (
        <button
          type="button"
          onClick={() => onToggleSelect(material.id)}
          className="text-muted-foreground hover:text-primary shrink-0 transition-colors"
          aria-label="select"
        >
          {selected ? (
            <CheckSquare className="w-4 h-4 text-primary" />
          ) : (
            <Square className="w-4 h-4 opacity-60 group-hover:opacity-100" />
          )}
        </button>
      )}

      {/* Kind Icon */}
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>
        <IconEl className="w-4 h-4" />
      </div>

      {/* Main Title + Meta */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => (canPreview ? onPreview(material) : canEdit && onEdit(material))}
            className="text-sm font-semibold text-foreground hover:text-primary transition-colors text-start truncate max-w-full"
            title={material.title}
          >
            {material.title}
          </button>

          {material.is_reference && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400">
              {isAr ? "مرجع" : "Ref"}
            </span>
          )}
          {material.is_assignment && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400">
              {isAr ? "تكليف" : "Task"}
            </span>
          )}
          {kindBadge && (
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${kindBadge.cls}`}>
              {kindBadge.label}
            </span>
          )}
          {info.hasDocFile && info.hasPlayableVideo && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/12 text-blue-600 dark:text-blue-400">
              + PDF
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground flex-wrap">
          {showCourseBadge && course && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-secondary/80 text-foreground/80 font-medium">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: `hsl(${course.color})` }}
              />
              {course.code ? `${course.code} — ` : ""}
              {translateCourseName(course.name, lang)}
            </span>
          )}
          {showCategoryBadge && (
            <span
              className={`px-1.5 py-0.2 rounded font-medium ${
                category
                  ? "bg-primary/10 text-primary"
                  : "bg-amber-500/12 text-amber-600 dark:text-amber-400"
              }`}
            >
              {category
                ? isAr
                  ? category.name_ar
                  : category.name_en
                : isAr
                  ? "بدون قسم ⚠️"
                  : "Uncategorized ⚠️"}
            </span>
          )}
          {material.section_number && material.section_number !== "all" && (
            <span className="px-1.5 py-0.2 rounded bg-secondary text-foreground/75">
              {material.section_number.startsWith("سكشن")
                ? material.section_number
                : isAr
                  ? `سكشن ${material.section_number}`
                  : `Sec ${material.section_number}`}
            </span>
          )}
          {material.notes && (
            <span className="truncate max-w-[180px] text-amber-600/90 dark:text-amber-400/90" title={material.notes}>
              📝 {material.notes}
            </span>
          )}
          {dateStr && (
            <span className="inline-flex items-center gap-0.5 opacity-80">
              <Clock className="w-3 h-3" /> {dateStr}
            </span>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-1 shrink-0">
        {canReorder && onMoveStep && (
          <div className="hidden sm:flex items-center gap-0.5 me-1">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => onMoveStep(material.id, -1)}
              title={isAr ? "تحريك للأعلى" : "Move up"}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-25 transition-colors"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isLast}
              onClick={() => onMoveStep(material.id, 1)}
              title={isAr ? "تحريك للأسفل" : "Move down"}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-25 transition-colors"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {canPreview && (
          <button
            type="button"
            onClick={() => onPreview(material)}
            title={isAr ? "معاينة / فتح" : "Preview / Open"}
            className="p-1.5 rounded-lg hover:bg-primary/12 text-muted-foreground hover:text-primary transition-colors"
          >
            <Eye className="w-4 h-4" />
          </button>
        )}

        {canEdit && (
          <button
            type="button"
            onClick={() => onEdit(material)}
            title={isAr ? "تعديل" : "Edit"}
            className="p-1.5 rounded-lg hover:bg-primary/12 text-muted-foreground hover:text-primary transition-colors"
          >
            <Pencil className="w-4 h-4" />
          </button>
        )}

        {canDelete && !material.archived && (
          <button
            type="button"
            onClick={() => onArchive(material.id)}
            title={isAr ? "أرشفة" : "Archive"}
            className="p-1.5 rounded-lg hover:bg-amber-500/15 text-muted-foreground hover:text-amber-600 transition-colors"
          >
            <Archive className="w-4 h-4" />
          </button>
        )}

        {canDelete && material.archived && (
          <button
            type="button"
            onClick={() => onUnarchive(material.id)}
            title={isAr ? "استعادة من الأرشيف" : "Unarchive"}
            className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-muted-foreground hover:text-emerald-600 transition-colors"
          >
            <ArchiveRestore className="w-4 h-4" />
          </button>
        )}

        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(material.id)}
            title={isAr ? "حذف" : "Delete"}
            className="p-1.5 rounded-lg hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Main Explorer Component ───
const AdminMaterialsExplorer: React.FC<AdminMaterialsExplorerProps> = ({
  materials,
  courses,
  departments,
  categories,
  canAddMaterials,
  canEdit,
  canDelete,
  showUploadPanel,
  onToggleUploadPanel,
  onQuickUploadForCourse,
  onArchive,
  onUnarchive,
  onDelete,
  onUpdate,
}) => {
  const { lang, t } = useI18n();
  const isAr = lang === "ar";

  // Navigation & filter state
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("folders");
  const [innerViewMode, setInnerViewMode] = useState<"compact" | "cards">("compact");
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState<MediaKindFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("custom");
  const [showArchived, setShowArchived] = useState(false);
  const [folderFilter, setFolderFilter] = useState<FolderFilter>("all");
  const [visibleCount, setVisibleCount] = useState(40);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkMoveCourseId, setBulkMoveCourseId] = useState<string>("__keep__");
  const [bulkMoveCategoryId, setBulkMoveCategoryId] = useState<string>("__keep__");
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  // Preview modals state
  const [previewPdfMat, setPreviewPdfMat] = useState<Material | null>(null);
  const [previewVideoMat, setPreviewVideoMat] = useState<{ url: string; title: string; displayName?: string } | null>(null);

  // Quick Edit modal state (used from Compact Table rows)
  const [editingMat, setEditingMat] = useState<Material | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCourseId, setEditCourseId] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editVideoUrl, setEditVideoUrl] = useState("");
  const [editExternalLink, setEditExternalLink] = useState("");
  const [editSubmissionLink, setEditSubmissionLink] = useState("");
  const [editDeadline, setEditDeadline] = useState("");
  const [editPdfDisplayName, setEditPdfDisplayName] = useState("");
  const [editIsList, setEditIsList] = useState(false);
  const [editIsReference, setEditIsReference] = useState(false);
  const [editListContent, setEditListContent] = useState("");
  const [editSectionNumber, setEditSectionNumber] = useState("all");
  const [editNotes, setEditNotes] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editCldUploading, setEditCldUploading] = useState(false);
  const [editCldProgress, setEditCldProgress] = useState(0);

  // Lookup maps
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Reset selectedCourseId if top-level filters removed it
  useEffect(() => {
    if (selectedCourseId && !courseMap.has(selectedCourseId)) {
      setSelectedCourseId(null);
      setSelectedCategoryTab("all");
    }
  }, [selectedCourseId, courseMap]);

  // Reset visible count and selection when navigation changes
  useEffect(() => {
    setVisibleCount(selectedCourseId ? 100 : 40);
    setSelectedIds(new Set());
  }, [selectedCourseId, selectedCategoryTab, showArchived, mediaFilter, searchQuery, viewMode]);

  // Materials scoped to visible courses
  const scopedMaterials = useMemo(
    () => materials.filter((m) => courseMap.has(m.course_id)),
    [materials, courseMap]
  );

  // Active vs Archived counts for the current course (or all courses)
  const { activeCount, archivedCount } = useMemo(() => {
    let act = 0;
    let arch = 0;
    for (const m of scopedMaterials) {
      if (selectedCourseId && m.course_id !== selectedCourseId) continue;
      if (m.archived) arch++;
      else act++;
    }
    return { activeCount: act, archivedCount: arch };
  }, [scopedMaterials, selectedCourseId]);

  // Stats per course for Course Folders view
  const courseFolderStats = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        pdfs: number;
        videos: number;
        assignments: number;
        references: number;
        uncategorized: number;
        latestCreatedAt: string;
      }
    >();

    for (const c of courses) {
      map.set(c.id, {
        total: 0,
        pdfs: 0,
        videos: 0,
        assignments: 0,
        references: 0,
        uncategorized: 0,
        latestCreatedAt: "",
      });
    }

    for (const m of scopedMaterials) {
      if (Boolean(m.archived) !== showArchived) continue;
      const st = map.get(m.course_id);
      if (!st) continue;
      st.total++;
      const info = classifyMaterial(m);
      if (info.hasDocFile) st.pdfs++;
      if (info.hasPlayableVideo) st.videos++;
      if (m.is_assignment) st.assignments++;
      if (m.is_reference) st.references++;
      if (!m.category_id || !categoryMap.has(m.category_id)) st.uncategorized++;
      if (m.created_at && m.created_at > st.latestCreatedAt) {
        st.latestCreatedAt = m.created_at;
      }
    }
    return map;
  }, [courses, scopedMaterials, showArchived, categoryMap]);

  // Filtered Course Folders list
  const visibleCourseFolders = useMemo(() => {
    return courses
      .filter((c) => {
        const st = courseFolderStats.get(c.id);
        if (!st) return false;
        if (folderFilter === "nonempty") return st.total > 0;
        if (folderFilter === "empty") return st.total === 0;
        if (folderFilter === "uncategorized") return st.uncategorized > 0;
        return true;
      })
      .sort((a, b) => {
        // Put courses with files first, then sort by year/semester/name
        const sa = courseFolderStats.get(a.id)?.total || 0;
        const sb = courseFolderStats.get(b.id)?.total || 0;
        if ((sa > 0) !== (sb > 0)) return sa > 0 ? -1 : 1;
        const ya = a.academic_year || "1";
        const yb = b.academic_year || "1";
        if (ya !== yb) return ya.localeCompare(yb);
        return (a.code || a.name).localeCompare(b.code || b.name);
      });
  }, [courses, courseFolderStats, folderFilter]);

  const activeCourse = selectedCourseId ? courseMap.get(selectedCourseId) || null : null;

  // Categories for the currently open course
  const activeCourseCategories = useMemo(() => {
    if (!activeCourse) return categories;
    return categoriesForDepartment(
      categories,
      activeCourse.department_id ?? null,
      activeCourse.academic_year ?? null
    );
  }, [activeCourse, categories]);

  // Category tab counts inside open course
  const categoryTabCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let uncat = 0;
    let total = 0;
    const validCatIds = new Set(activeCourseCategories.map((c) => c.id));

    for (const m of scopedMaterials) {
      if (Boolean(m.archived) !== showArchived) continue;
      if (selectedCourseId && m.course_id !== selectedCourseId) continue;
      total++;
      if (!m.category_id || !validCatIds.has(m.category_id)) {
        uncat++;
      } else {
        counts.set(m.category_id, (counts.get(m.category_id) || 0) + 1);
      }
    }
    return { counts, uncat, total };
  }, [scopedMaterials, showArchived, selectedCourseId, activeCourseCategories]);

  // Filtered & sorted materials list
  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const validCatIds = new Set(activeCourseCategories.map((c) => c.id));

    const list = scopedMaterials.filter((m) => {
      if (Boolean(m.archived) !== showArchived) return false;
      if (selectedCourseId && m.course_id !== selectedCourseId) return false;

      // Category tab filter
      if (selectedCategoryTab === "__uncat__") {
        if (m.category_id && validCatIds.has(m.category_id)) return false;
      } else if (selectedCategoryTab !== "all") {
        if (m.category_id !== selectedCategoryTab) return false;
      }

      // Media filter chip
      if (mediaFilter !== "all") {
        const info = classifyMaterial(m);
        if (mediaFilter === "files" && !info.hasDocFile) return false;
        if (mediaFilter === "videos" && !info.hasPlayableVideo) return false;
        if (mediaFilter === "lists" && !m.is_list) return false;
        if (mediaFilter === "references" && !m.is_reference) return false;
        if (mediaFilter === "assignments" && !m.is_assignment) return false;
        if (mediaFilter === "uncategorized" && m.category_id && categoryMap.has(m.category_id)) return false;
      }

      // Live search query across title, display name, course name/code, notes, section, URLs
      if (q) {
        const c = courseMap.get(m.course_id);
        const cat = m.category_id ? categoryMap.get(m.category_id) : null;
        const haystack = [
          m.title,
          m.pdf_display_name || "",
          m.notes || "",
          m.section_number || "",
          c?.name || "",
          c?.code || "",
          c ? translateCourseName(c.name, "ar") : "",
          cat?.name_ar || "",
          cat?.name_en || "",
          m.video_url || "",
          m.external_link || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    // Sort
    return [...list].sort((a, b) => {
      if (sortMode === "newest") {
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      }
      if (sortMode === "oldest") {
        return String(a.created_at || "").localeCompare(String(b.created_at || ""));
      }
      if (sortMode === "alpha") {
        return a.title.localeCompare(b.title, isAr ? "ar" : "en", { numeric: true });
      }
      // "custom" (same as student order: sort_order ASC, then created_at DESC)
      const aHas = a.sort_order !== null && a.sort_order !== undefined;
      const bHas = b.sort_order !== null && b.sort_order !== undefined;
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas && a.sort_order !== b.sort_order) return (a.sort_order as number) - (b.sort_order as number);
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
  }, [
    scopedMaterials,
    showArchived,
    selectedCourseId,
    selectedCategoryTab,
    mediaFilter,
    searchQuery,
    sortMode,
    activeCourseCategories,
    courseMap,
    categoryMap,
    isAr,
  ]);

  // Drag-and-drop reorder state
  const canReorder = Boolean(
    canEdit &&
      selectedCourseId &&
      selectedCategoryTab !== "all" &&
      selectedCategoryTab !== "__uncat__" &&
      sortMode === "custom" &&
      !searchQuery.trim() &&
      mediaFilter === "all" &&
      !showArchived
  );

  const [orderedList, setOrderedList] = useState<Material[]>(filteredMaterials);
  useEffect(() => {
    setOrderedList(filteredMaterials);
  }, [filteredMaterials]);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const persistReorder = useCallback(
    async (reordered: Material[], previous: Material[]) => {
      setOrderedList(reordered);
      const toastId = "admin-reorder";
      toast.loading(isAr ? "جاري حفظ الترتيب..." : "Saving order...", { id: toastId });
      try {
        await db.reorderMaterials(reordered.map((m) => m.id));
        toast.success(isAr ? "تم حفظ الترتيب ✅" : "Order saved ✅", { id: toastId });
        await onUpdate();
      } catch {
        setOrderedList(previous);
        toast.error(isAr ? "فشل حفظ الترتيب" : "Failed to save order", { id: toastId });
      }
    },
    [isAr, onUpdate]
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIdx = orderedList.findIndex((m) => m.id === active.id);
      const newIdx = orderedList.findIndex((m) => m.id === over.id);
      if (oldIdx === -1 || newIdx === -1) return;
      const reordered = arrayMove(orderedList, oldIdx, newIdx);
      await persistReorder(reordered, orderedList);
    },
    [orderedList, persistReorder]
  );

  const handleMoveStep = useCallback(
    async (id: string, delta: -1 | 1) => {
      const idx = orderedList.findIndex((m) => m.id === id);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= orderedList.length) return;
      const reordered = arrayMove(orderedList, idx, target);
      await persistReorder(reordered, orderedList);
    },
    [orderedList, persistReorder]
  );

  // Determine whether we are currently showing the Course Folders Grid or File List
  const showingFolderGrid =
    viewMode === "folders" &&
    !selectedCourseId &&
    !searchQuery.trim() &&
    mediaFilter === "all";

  const activeFileLayout: "compact" | "cards" =
    viewMode === "cards"
      ? "cards"
      : viewMode === "compact"
        ? "compact"
        : innerViewMode;

  const displayedItems = orderedList.slice(0, visibleCount);
  const remainingCount = Math.max(0, orderedList.length - displayedItems.length);

  // Selection helpers
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allDisplayedSelected =
    displayedItems.length > 0 && displayedItems.every((m) => selectedIds.has(m.id));

  const toggleSelectAllDisplayed = () => {
    if (allDisplayedSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedItems.map((m) => m.id)));
    }
  };

  // Preview handler for compact row
  const handlePreview = (m: Material) => {
    const info = classifyMaterial(m);
    if (info.primaryVideoUrl) {
      if (info.hasSharePoint) {
        window.open(info.primaryVideoUrl, "_blank", "noopener,noreferrer");
        return;
      }
      setPreviewVideoMat({
        url: info.primaryVideoUrl,
        title: m.title,
        displayName: m.pdf_display_name || undefined,
      });
      return;
    }
    if (info.safePdf) {
      if (
        info.safePdf.includes("r2.dev") ||
        info.safePdf.includes("r2.cloudflarestorage.com") ||
        info.safePdf.includes("supabase.co")
      ) {
        setPreviewPdfMat(m);
      } else {
        window.open(info.safePdf, "_blank", "noopener,noreferrer");
      }
      return;
    }
    if (info.safeExt) {
      window.open(info.safeExt, "_blank", "noopener,noreferrer");
    }
  };

  // Quick Edit modal openers & handlers
  const openQuickEdit = (m: Material) => {
    const info = classifyMaterial(m);
    setEditingMat(m);
    setEditTitle(m.title);
    setEditCourseId(m.course_id);
    setEditCategoryId(m.category_id || "");
    setEditVideoUrl(m.video_url || info.primaryVideoUrl || "");
    setEditExternalLink(m.external_link || "");
    setEditSubmissionLink(m.submission_link || "");
    setEditDeadline(m.deadline ? m.deadline.slice(0, 16) : "");
    setEditPdfDisplayName(m.pdf_display_name || "");
    setEditIsList(Boolean(m.is_list));
    setEditIsReference(Boolean(m.is_reference));
    setEditListContent(m.list_content || "");
    setEditSectionNumber(m.section_number || "all");
    setEditNotes(m.notes || "");
  };

  const editVideoValidation = useMemo(() => {
    if (!editVideoUrl.trim()) return null;
    return parseCloudinaryVideo(editVideoUrl, {
      requireCloudinary: false,
      allowYouTube: true,
      allowSharePoint: true,
    });
  }, [editVideoUrl]);

  const handleQuickEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMat) return;
    if (!editTitle.trim()) {
      toast.error(isAr ? "العنوان مطلوب" : "Title is required");
      return;
    }
    let finalVideoUrl: string | null = null;
    if (editVideoUrl.trim()) {
      const parsed = parseCloudinaryVideo(editVideoUrl, {
        requireCloudinary: false,
        allowYouTube: true,
        allowSharePoint: true,
      });
      if (!parsed.isValid) {
        toast.error(parsed.error || (isAr ? "رابط الفيديو غير صالح" : "Invalid video URL"));
        return;
      }
      finalVideoUrl = parsed.normalizedUrl;
    }

    setEditSaving(true);
    try {
      await db.updateMaterial(editingMat.id, {
        title: editTitle.trim(),
        course_id: editCourseId,
        category_id: editCategoryId || null,
        video_url: finalVideoUrl,
        external_link: editExternalLink.trim() ? normalizeLink(editExternalLink) : null,
        submission_link:
          editingMat.is_assignment && editSubmissionLink.trim()
            ? normalizeLink(editSubmissionLink)
            : null,
        deadline: editDeadline || null,
        pdf_display_name: editPdfDisplayName.trim() || null,
        is_list: editIsList,
        is_reference: editIsReference,
        list_content: editIsList ? editListContent : null,
        section_number: editSectionNumber === "all" ? null : editSectionNumber,
        notes: editNotes.trim() || null,
      });
      toast.success(isAr ? "تم التعديل بنجاح ✅" : "Updated successfully ✅");
      setEditingMat(null);
      await onUpdate();
      db.addAuditLog(`تعديل مادة: ${editTitle.trim()}`, `ID: ${editingMat.id}`, {
        action_type: "edit",
        related_material_id: editingMat.id,
      }).catch(() => {});
    } catch {
      toast.error(isAr ? "فشل التعديل" : "Update failed");
    } finally {
      setEditSaving(false);
    }
  };

  const handleQuickEditCloudinaryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setEditCldUploading(true);
    setEditCldProgress(0);
    const courseObj = courseMap.get(editCourseId);
    const subfolder = courseObj?.code?.replace(/[^A-Za-z0-9_-]/g, "") || undefined;
    try {
      const res = await uploadVideoToCloudinary(file, {
        subfolder,
        onProgress: (pct) => setEditCldProgress(pct),
      });
      setEditVideoUrl(res.secureUrl);
      toast.success(isAr ? "تم رفع الفيديو على Cloudinary CDN ✅" : "Uploaded to Cloudinary CDN ✅");
    } catch (err: any) {
      toast.error(err?.message || (isAr ? "فشل رفع الفيديو" : "Upload failed"));
    } finally {
      setEditCldUploading(false);
      setEditCldProgress(0);
    }
  };

  // Bulk operations
  const handleBulkArchiveToggle = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    const toastId = "bulk-archive";
    toast.loading(
      showArchived
        ? isAr
          ? `جاري استعادة ${ids.length} ملف...`
          : `Unarchiving ${ids.length} items...`
        : isAr
          ? `جاري أرشفة ${ids.length} ملف...`
          : `Archiving ${ids.length} items...`,
      { id: toastId }
    );
    try {
      for (const id of ids) {
        if (showArchived) await db.unarchiveMaterial(id);
        else await db.archiveMaterial(id);
      }
      setSelectedIds(new Set());
      await onUpdate();
      toast.success(
        showArchived
          ? isAr
            ? `تم استعادة ${ids.length} ملف ✅`
            : `Restored ${ids.length} items ✅`
          : isAr
            ? `تم أرشفة ${ids.length} ملف ✅`
            : `Archived ${ids.length} items ✅`,
        { id: toastId }
      );
    } catch {
      toast.error(isAr ? "فشلت العملية الجماعية" : "Bulk operation failed", { id: toastId });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkMoveConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (bulkMoveCourseId === "__keep__" && bulkMoveCategoryId === "__keep__") {
      toast.error(isAr ? "اختر مقرر أو قسم للنقل إليه" : "Select a destination course or category");
      return;
    }
    setBulkBusy(true);
    const toastId = "bulk-move";
    toast.loading(isAr ? `جاري نقل ${ids.length} ملف...` : `Moving ${ids.length} items...`, {
      id: toastId,
    });
    try {
      const updates: { course_id?: string; category_id?: string | null } = {};
      if (bulkMoveCourseId !== "__keep__") updates.course_id = bulkMoveCourseId;
      if (bulkMoveCategoryId !== "__keep__") {
        updates.category_id = bulkMoveCategoryId === "__none__" ? null : bulkMoveCategoryId;
      }
      for (const id of ids) {
        await db.updateMaterial(id, updates);
      }
      setSelectedIds(new Set());
      setBulkMoveOpen(false);
      setBulkMoveCourseId("__keep__");
      setBulkMoveCategoryId("__keep__");
      await onUpdate();
      toast.success(isAr ? `تم نقل ${ids.length} ملف بنجاح ✅` : `Moved ${ids.length} items ✅`, {
        id: toastId,
      });
    } catch {
      toast.error(isAr ? "فشل نقل الملفات" : "Failed to move items", { id: toastId });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    const toastId = "bulk-delete";
    toast.loading(isAr ? `جاري حذف ${ids.length} ملف...` : `Deleting ${ids.length} items...`, {
      id: toastId,
    });
    try {
      for (const id of ids) {
        await db.deleteMaterial(id);
      }
      setSelectedIds(new Set());
      setBulkDeleteConfirmOpen(false);
      await onUpdate();
      toast.success(isAr ? `تم حذف ${ids.length} ملف ✅` : `Deleted ${ids.length} items ✅`, {
        id: toastId,
      });
      db.addAuditLog(`حذف جماعي (${ids.length} ملف)`, `IDs: ${ids.slice(0, 5).join(", ")}`, {
        action_type: "delete",
      }).catch(() => {});
    } catch {
      toast.error(isAr ? "فشل الحذف الجماعي" : "Bulk delete failed", { id: toastId });
    } finally {
      setBulkBusy(false);
    }
  };

  // Categories for bulk move target course
  const bulkMoveTargetCourse =
    bulkMoveCourseId !== "__keep__" ? courseMap.get(bulkMoveCourseId) : activeCourse;
  const bulkMoveCategories = bulkMoveTargetCourse
    ? categoriesForDepartment(
        categories,
        bulkMoveTargetCourse.department_id ?? null,
        bulkMoveTargetCourse.academic_year ?? null
      )
    : categories;

  const editCourseObj = courseMap.get(editCourseId);
  const editCategories = editCourseObj
    ? categoriesForDepartment(categories, editCourseObj.department_id ?? null, editCourseObj.academic_year ?? null)
    : categories;

  return (
    <div className="space-y-4">
      {/* ─── TOP COMMAND BAR ─── */}
      <div className="glass-card rounded-2xl p-3.5 sm:p-4 space-y-3 border border-border/70">
        {/* Row 1: Breadcrumb + Upload Drawer Toggle + View Mode Switcher */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {activeCourse ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedCourseId(null);
                    setSelectedCategoryTab("all");
                    setViewMode("folders");
                  }}
                  className="h-8 gap-1 text-xs rounded-full px-3"
                >
                  {isAr ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                  {isAr ? "كل المقررات" : "All Courses"}
                </Button>
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: `hsl(${activeCourse.color})` }}
                  />
                  <h2 className="font-display font-bold text-sm sm:text-base truncate">
                    {activeCourse.code ? `[${activeCourse.code}] ` : ""}
                    {translateCourseName(activeCourse.name, lang)}
                  </h2>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/12 text-primary shrink-0">
                    {activeCount} {isAr ? "ملف" : "files"}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-primary shrink-0" />
                <h2 className="font-display font-bold text-base sm:text-lg">
                  {isAr ? "مستعرض الملفات والمواد" : "Materials Explorer"}
                </h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-primary/12 text-primary">
                  {courses.length} {isAr ? "مقرر" : "courses"} • {activeCount} {isAr ? "ملف" : "files"}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {activeCourse && canAddMaterials && (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  onQuickUploadForCourse(
                    activeCourse.id,
                    selectedCategoryTab !== "all" && selectedCategoryTab !== "__uncat__"
                      ? selectedCategoryTab
                      : undefined
                  )
                }
                className="h-8 gap-1 text-xs rounded-full"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAr ? "رفع لهذا المقرر" : "Upload Here"}
              </Button>
            )}

            {/* View Switcher */}
            <div className="flex items-center bg-secondary/70 rounded-xl p-0.5 border border-border/50">
              {!activeCourse && (
                <button
                  type="button"
                  onClick={() => setViewMode("folders")}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    viewMode === "folders"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isAr ? "مجلدات" : "Folders"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (activeCourse) setInnerViewMode("compact");
                  else setViewMode("compact");
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  (activeCourse ? innerViewMode === "compact" : viewMode === "compact")
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? "جدول" : "List"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeCourse) setInnerViewMode("cards");
                  else setViewMode("cards");
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  (activeCourse ? innerViewMode === "cards" : viewMode === "cards")
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? "كروت" : "Cards"}</span>
              </button>
            </div>

            {canAddMaterials && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onToggleUploadPanel}
                title={showUploadPanel ? (isAr ? "توسيع المستعرض" : "Expand explorer") : (isAr ? "إظهار نموذج الرفع" : "Show upload panel")}
                className="h-8 gap-1.5 text-xs hidden lg:inline-flex"
              >
                {showUploadPanel ? (
                  <>
                    <PanelRightClose className="w-3.5 h-3.5" />
                    <span>{isAr ? "توسيع" : "Expand"}</span>
                  </>
                ) : (
                  <>
                    <PanelRightOpen className="w-3.5 h-3.5" />
                    <span>{isAr ? "نموذج الرفع" : "Upload Form"}</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Row 2: Instant Global Search + Sort + Active/Archived */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-muted-foreground absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeCourse
                  ? isAr
                    ? `ابحث داخل ${translateCourseName(activeCourse.name, lang)}...`
                    : `Search inside ${activeCourse.name}...`
                  : isAr
                    ? "ابحث بالاسم أو كود المادة أو الملاحظة في كل الملفات..."
                    : "Search any file, course code, or note across all courses..."
              }
              className="ps-9 pe-8 h-9 text-xs bg-secondary/50 border-border/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!showingFolderGrid && (
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground hidden sm:block" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-9 rounded-lg bg-secondary/50 border border-border/60 px-2.5 text-xs font-medium text-foreground"
              >
                <option value="custom">{isAr ? "الترتيب المخصص (السحب)" : "Custom Order"}</option>
                <option value="newest">{isAr ? "الأحدث أولاً" : "Newest First"}</option>
                <option value="oldest">{isAr ? "الأقدم أولاً" : "Oldest First"}</option>
                <option value="alpha">{isAr ? "أبجدي (أ - ي)" : "Alphabetical (A-Z)"}</option>
              </select>
            </div>
          )}

          {/* Active / Archived Switch */}
          <div className="flex items-center bg-secondary/60 rounded-lg p-0.5 border border-border/50 text-xs">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition-all ${
                !showArchived ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {isAr ? `النشطة (${activeCount})` : `Active (${activeCount})`}
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition-all ${
                showArchived ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 shadow-sm" : "text-muted-foreground"
              }`}
            >
              {isAr ? `المؤرشفة (${archivedCount})` : `Archived (${archivedCount})`}
            </button>
          </div>
        </div>

        {/* Row 3: Quick Media Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
          {(
            [
              { id: "all", label: isAr ? "الكل" : "All" },
              { id: "files", label: isAr ? "📄 ملفات / PDF" : "📄 PDF / Docs" },
              { id: "videos", label: isAr ? "🎥 فيديوهات / يوتيوب" : "🎥 Videos" },
              { id: "lists", label: isAr ? "📋 قوائم (Playlist)" : "📋 Lists" },
              { id: "references", label: isAr ? "📚 مراجع" : "📚 References" },
              { id: "assignments", label: isAr ? "📝 تكليفات" : "📝 Assignments" },
              { id: "uncategorized", label: isAr ? "⚠️ بدون قسم" : "⚠️ Uncategorized" },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setMediaFilter(chip.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all border ${
                mediaFilter === chip.id
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-secondary/40 text-muted-foreground hover:text-foreground border-border/50"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Row 4 (Inside a Course): Category Tabs */}
        {activeCourse && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-border/50 scrollbar-hide">
            <button
              type="button"
              onClick={() => setSelectedCategoryTab("all")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                selectedCategoryTab === "all"
                  ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                  : "bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              {isAr ? `الكل (${categoryTabCounts.total})` : `All (${categoryTabCounts.total})`}
            </button>

            {activeCourseCategories.map((cat) => {
              const cnt = categoryTabCounts.counts.get(cat.id) || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryTab(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    selectedCategoryTab === cat.id
                      ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                      : "bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{isAr ? cat.name_ar : cat.name_en}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      cnt > 0 ? "bg-background/80 text-foreground" : "opacity-50"
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}

            {categoryTabCounts.uncat > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategoryTab("__uncat__")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1 ${
                  selectedCategoryTab === "__uncat__"
                    ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/40"
                    : "bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/15"
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                {isAr ? `بدون قسم (${categoryTabCounts.uncat})` : `Uncategorized (${categoryTabCounts.uncat})`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ─── FLOATING BULK ACTION BAR ─── */}
      {!showingFolderGrid && selectedIds.size > 0 && (
        <div className="sticky top-20 z-20 flex items-center justify-between gap-2 flex-wrap p-3 rounded-2xl bg-primary/12 border border-primary/35 backdrop-blur-xl shadow-lg">
          <div className="flex items-center gap-2 text-xs font-bold text-primary">
            <CheckSquare className="w-4 h-4" />
            <span>
              {isAr ? `تم تحديد ${selectedIds.size} ملف` : `${selectedIds.size} selected`}
            </span>
            <button
              type="button"
              onClick={toggleSelectAllDisplayed}
              className="text-[11px] underline hover:opacity-80 font-semibold ms-1"
            >
              {allDisplayedSelected
                ? isAr
                  ? "إلغاء الكل"
                  : "Deselect all"
                : isAr
                  ? `تحديد الكل (${displayedItems.length})`
                  : `Select all (${displayedItems.length})`}
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={bulkBusy}
                onClick={() => {
                  setBulkMoveCourseId(selectedCourseId || "__keep__");
                  setBulkMoveCategoryId("__keep__");
                  setBulkMoveOpen(true);
                }}
                className="h-8 gap-1.5 text-xs bg-background/90"
              >
                <FolderInput className="w-3.5 h-3.5 text-primary" />
                {isAr ? "نقل لمقرر / قسم" : "Move"}
              </Button>
            )}
            {canDelete && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={bulkBusy}
                onClick={handleBulkArchiveToggle}
                className="h-8 gap-1.5 text-xs bg-background/90"
              >
                {showArchived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5 text-emerald-500" />
                    {isAr ? "استعادة المحدد" : "Unarchive"}
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5 text-amber-500" />
                    {isAr ? "أرشفة المحدد" : "Archive"}
                  </>
                )}
              </Button>
            )}
            {canDelete && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={bulkBusy}
                onClick={() => setBulkDeleteConfirmOpen(true)}
                className="h-8 gap-1.5 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isAr ? "حذف المحدد" : "Delete"}
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              onClick={() => setSelectedIds(new Set())}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ─── MAIN CONTENT AREA ─── */}
      {showingFolderGrid ? (
        /* COURSE FOLDERS GRID */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap px-1">
            <p className="text-xs text-muted-foreground">
              {isAr
                ? "اضغط على أي مقرر لفتح ملفاته مرتبة حسب الأقسام (المحاضرات، السكاشن، التسجيلات، التكليفات):"
                : "Click any course folder to browse and organize its files by category:"}
            </p>
            <div className="flex items-center gap-1 text-[11px]">
              {(
                [
                  { id: "all", label: isAr ? "الكل" : "All" },
                  { id: "nonempty", label: isAr ? "بها ملفات" : "With files" },
                  { id: "uncategorized", label: isAr ? "غير مصنفة ⚠️" : "Uncategorized ⚠️" },
                  { id: "empty", label: isAr ? "فارغة" : "Empty" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFolderFilter(f.id)}
                  className={`px-2 py-1 rounded-lg font-semibold transition-all ${
                    folderFilter === f.id
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:bg-secondary/60"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visibleCourseFolders.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-muted-foreground">
              {isAr ? "لا توجد مقررات مطابقة للفلتر الحالي." : "No courses match the current filter."}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleCourseFolders.map((course) => {
                const st = courseFolderStats.get(course.id)!;
                const dept = course.department_id ? deptMap.get(course.department_id) : null;
                const latestStr = st.latestCreatedAt
                  ? safeFormatDate(st.latestCreatedAt, "d MMM", { locale: isAr ? ar : enUS })
                  : "";

                return (
                  <div
                    key={course.id}
                    onClick={() => {
                      setSelectedCourseId(course.id);
                      setSelectedCategoryTab("all");
                    }}
                    className="group glass-card rounded-2xl p-4 border border-border/60 hover:border-primary/45 hover:shadow-md transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-3"
                  >
                    {/* Color accent bar */}
                    <div
                      className="absolute inset-y-0 start-0 w-1.5 rounded-s-2xl"
                      style={{ backgroundColor: `hsl(${course.color})` }}
                    />

                    <div className="ps-2 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {course.code && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-secondary text-foreground">
                              {course.code}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-secondary/60 text-muted-foreground">
                            {yearLabel(course.academic_year || "1", lang)} •{" "}
                            {(course.semester || "2") === "1"
                              ? isAr
                                ? "فصل 1"
                                : "S1"
                              : isAr
                                ? "فصل 2"
                                : "S2"}
                          </span>
                          {dept && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary">
                              {isAr ? dept.name_ar : dept.name_en}
                            </span>
                          )}
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                            st.total > 0
                              ? "bg-primary/15 text-primary"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {st.total}
                        </span>
                      </div>

                      <h3 className="font-display font-bold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                        {translateCourseName(course.name, lang)}
                      </h3>
                    </div>

                    {/* File type breakdown pills + quick upload */}
                    <div className="ps-2 pt-2 border-t border-border/40 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-semibold">
                        {st.pdfs > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            📄 {st.pdfs}
                          </span>
                        )}
                        {st.videos > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                            🎥 {st.videos}
                          </span>
                        )}
                        {st.assignments > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                            📝 {st.assignments}
                          </span>
                        )}
                        {st.references > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                            📚 {st.references}
                          </span>
                        )}
                        {st.uncategorized > 0 && (
                          <span
                            className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400"
                            title={isAr ? "ملفات بدون قسم" : "Uncategorized"}
                          >
                            ⚠️ {st.uncategorized}
                          </span>
                        )}
                        {st.total === 0 && (
                          <span className="text-muted-foreground font-normal">
                            {isAr ? "مجلد فارغ" : "Empty folder"}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {latestStr && (
                          <span className="text-[10px] text-muted-foreground">{latestStr}</span>
                        )}
                        {canAddMaterials && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickUploadForCourse(course.id);
                            }}
                            title={isAr ? "رفع ملف لهذا المقرر" : "Quick upload to this course"}
                            className="opacity-80 group-hover:opacity-100 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/12 hover:bg-primary text-primary hover:text-primary-foreground transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            {isAr ? "رفع" : "Add"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* FILE LIST (COMPACT TABLE OR FULL CARDS) */
        <div className="space-y-2.5">
          {/* Sub-header bar: Result count + Select All + Reorder hint */}
          <div className="flex items-center justify-between gap-2 flex-wrap px-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              {(canEdit || canDelete) && displayedItems.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectAllDisplayed}
                  className="inline-flex items-center gap-1.5 font-semibold text-foreground/80 hover:text-primary transition-colors"
                >
                  {allDisplayedSelected ? (
                    <CheckSquare className="w-4 h-4 text-primary" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                  <span>{isAr ? "تحديد الكل" : "Select all"}</span>
                </button>
              )}
              <span>
                {isAr
                  ? `عرض ${displayedItems.length} من ${orderedList.length} ملف`
                  : `Showing ${displayedItems.length} of ${orderedList.length} files`}
              </span>
            </div>

            {canReorder ? (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                <GripVertical className="w-3.5 h-3.5" />
                {isAr ? "اسحب أو استخدم الأسهم لإعادة الترتيب" : "Drag or use arrows to reorder"}
              </span>
            ) : activeCourse && selectedCategoryTab === "all" && canEdit ? (
              <span className="text-[11px]">
                {isAr ? "💡 اختر تبويب قسم معين أعلاه لتفعيل الترتيب بالسحب" : "💡 Select a specific category tab above to reorder"}
              </span>
            ) : null}
          </div>

          {orderedList.length === 0 ? (
            <div className="glass-card rounded-2xl p-12 text-center space-y-2">
              <p className="text-sm font-medium text-muted-foreground">{t("admin.noMaterials")}</p>
              {(searchQuery || mediaFilter !== "all" || selectedCategoryTab !== "all") && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearchQuery("");
                    setMediaFilter("all");
                    setSelectedCategoryTab("all");
                  }}
                >
                  {isAr ? "مسح الفلاتر" : "Reset filters"}
                </Button>
              )}
            </div>
          ) : activeFileLayout === "compact" ? (
            canReorder ? (
              <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={displayedItems.map((m) => m.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1.5">
                    {displayedItems.map((m, idx) => (
                      <CompactMaterialRow
                        key={m.id}
                        material={m}
                        course={courseMap.get(m.course_id)}
                        category={m.category_id ? categoryMap.get(m.category_id) : undefined}
                        showCourseBadge={!activeCourse}
                        showCategoryBadge={selectedCategoryTab === "all"}
                        selected={selectedIds.has(m.id)}
                        onToggleSelect={toggleSelect}
                        canEdit={canEdit}
                        canDelete={canDelete}
                        canReorder
                        isFirst={idx === 0}
                        isLast={idx === displayedItems.length - 1}
                        onMoveStep={handleMoveStep}
                        onPreview={handlePreview}
                        onEdit={openQuickEdit}
                        onArchive={onArchive}
                        onUnarchive={onUnarchive}
                        onDelete={onDelete}
                        lang={lang}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            ) : (
              <div className="space-y-1.5">
                {displayedItems.map((m, idx) => (
                  <CompactMaterialRow
                    key={m.id}
                    material={m}
                    course={courseMap.get(m.course_id)}
                    category={m.category_id ? categoryMap.get(m.category_id) : undefined}
                    showCourseBadge={!activeCourse}
                    showCategoryBadge={selectedCategoryTab === "all"}
                    selected={selectedIds.has(m.id)}
                    onToggleSelect={toggleSelect}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    canReorder={false}
                    isFirst={idx === 0}
                    isLast={idx === displayedItems.length - 1}
                    onPreview={handlePreview}
                    onEdit={openQuickEdit}
                    onArchive={onArchive}
                    onUnarchive={onUnarchive}
                    onDelete={onDelete}
                    lang={lang}
                  />
                ))}
              </div>
            )
          ) : canReorder ? (
            <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={displayedItems.map((m) => m.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-3">
                  {displayedItems.map((m, i) => (
                    <SortableCardWrapper
                      key={m.id}
                      material={m}
                      index={i}
                      canDelete={canDelete}
                      canEdit={canEdit}
                      onArchive={onArchive}
                      onUnarchive={onUnarchive}
                      onDelete={onDelete}
                      onUpdate={onUpdate}
                      categories={categories}
                      courses={courses}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className="space-y-3">
              {displayedItems.map((m, i) => (
                <MaterialCard
                  key={m.id}
                  material={m}
                  index={i}
                  isAdmin
                  showDelete={canDelete}
                  showEdit={canEdit}
                  onArchive={canDelete ? onArchive : undefined}
                  onUnarchive={canDelete ? onUnarchive : undefined}
                  onDelete={canDelete ? onDelete : undefined}
                  onUpdate={onUpdate}
                  categories={categories}
                  courses={courses}
                />
              ))}
            </div>
          )}

          {remainingCount > 0 && (
            <div className="pt-2 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibleCount((c) => c + 50)}
                className="rounded-full px-6 text-xs"
              >
                {isAr
                  ? `عرض المزيد (باقي ${remainingCount} ملف)`
                  : `Load more (${remainingCount} remaining)`}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ─── BULK MOVE DIALOG ─── */}
      <Dialog open={bulkMoveOpen} onOpenChange={setBulkMoveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FolderInput className="w-5 h-5 text-primary" />
              {isAr ? `نقل ${selectedIds.size} ملف دفعة واحدة` : `Move ${selectedIds.size} items`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                {isAr ? "المقرر المستهدف:" : "Target Course:"}
              </label>
              <select
                value={bulkMoveCourseId}
                onChange={(e) => {
                  setBulkMoveCourseId(e.target.value);
                  setBulkMoveCategoryId("__keep__");
                }}
                className="w-full rounded-lg bg-secondary/50 border border-input px-3 py-2 text-xs"
              >
                <option value="__keep__">{isAr ? "— إبقاء كل ملف في مقرره الحالي —" : "— Keep current course —"}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code ? `[${c.code}] ` : ""}
                    {translateCourseName(c.name, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                {isAr ? "القسم / النوع المستهدف:" : "Target Category:"}
              </label>
              <select
                value={bulkMoveCategoryId}
                onChange={(e) => setBulkMoveCategoryId(e.target.value)}
                className="w-full rounded-lg bg-secondary/50 border border-input px-3 py-2 text-xs"
              >
                <option value="__keep__">{isAr ? "— إبقاء القسم الحالي —" : "— Keep current category —"}</option>
                <option value="__none__">{isAr ? "بدون قسم" : "No category"}</option>
                {bulkMoveCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {isAr ? cat.name_ar : cat.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              <Button onClick={handleBulkMoveConfirm} disabled={bulkBusy} className="flex-1">
                {bulkBusy
                  ? isAr
                    ? "جاري النقل..."
                    : "Moving..."
                  : isAr
                    ? "تأكيد النقل"
                    : "Confirm Move"}
              </Button>
              <Button variant="outline" onClick={() => setBulkMoveOpen(false)} disabled={bulkBusy}>
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── BULK DELETE CONFIRM DIALOG ─── */}
      <Dialog open={bulkDeleteConfirmOpen} onOpenChange={setBulkDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-destructive">
              <Trash2 className="w-5 h-5" />
              {isAr ? "تأكيد الحذف الجماعي" : "Confirm Bulk Delete"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {isAr
              ? `هل أنت متأكد من حذف ${selectedIds.size} ملف؟ سيتم نقلها لسجل الحذف ويمكن للمالك استعادتها من سجل الإدارة عند الحاجة.`
              : `Delete ${selectedIds.size} selected items? They can still be restored from Audit Logs if needed.`}
          </p>
          <div className="flex gap-2 pt-2">
            <Button
              variant="destructive"
              onClick={handleBulkDeleteConfirm}
              disabled={bulkBusy}
              className="flex-1"
            >
              {bulkBusy ? (isAr ? "جاري الحذف..." : "Deleting...") : isAr ? "نعم، احذف" : "Delete"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setBulkDeleteConfirmOpen(false)}
              disabled={bulkBusy}
            >
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── QUICK EDIT MODAL (FROM COMPACT TABLE) ─── */}
      <Dialog open={Boolean(editingMat)} onOpenChange={(o) => !o && setEditingMat(null)}>
        <DialogContent className="sm:max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Pencil className="w-4 h-4 text-primary" />
              {isAr ? "تعديل المادة" : "Edit Material"}
            </DialogTitle>
          </DialogHeader>

          {editingMat && (
            <form onSubmit={handleQuickEditSave} className="space-y-3 pt-1">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  {isAr ? "العنوان" : "Title"}
                </label>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="bg-secondary/50"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">
                    {isAr ? "المقرر" : "Course"}
                  </label>
                  <select
                    value={editCourseId}
                    onChange={(e) => setEditCourseId(e.target.value)}
                    className="w-full rounded-lg bg-secondary/50 border border-input px-3 py-2 text-xs"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code ? `[${c.code}] ` : ""}
                        {translateCourseName(c.name, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">
                    {isAr ? "القسم / النوع" : "Category"}
                  </label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full rounded-lg bg-secondary/50 border border-input px-3 py-2 text-xs"
                  >
                    <option value="">{isAr ? "بدون قسم" : "None"}</option>
                    {editCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {isAr ? cat.name_ar : cat.name_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cloudinary / Video URL section */}
              <div className="p-3 rounded-xl bg-indigo-500/[0.06] border border-indigo-500/20 space-y-2">
                <label className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  {t("admin.cloudinaryUrl")}
                </label>
                <div className="flex items-center gap-1.5">
                  <Input
                    value={editVideoUrl}
                    onChange={(e) => setEditVideoUrl(e.target.value)}
                    placeholder={t("admin.cloudinaryPlaceholder")}
                    className="bg-background/80 text-xs font-mono"
                    dir="ltr"
                  />
                  {editVideoUrl.trim() && (
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-9 w-9 shrink-0"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(editVideoUrl.trim())
                          .then(() => toast.success(isAr ? "تم نسخ الرابط ✅" : "Copied ✅"))
                      }
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>

                <div>
                  <input
                    id="explorer-edit-cld-video"
                    type="file"
                    accept="video/*,audio/*,.mp4,.webm,.mov,.mkv,.avi,.mp3,.m4a,.wav"
                    className="hidden"
                    disabled={editCldUploading || editSaving}
                    onChange={handleQuickEditCloudinaryUpload}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={editCldUploading || editSaving}
                    onClick={() => document.getElementById("explorer-edit-cld-video")?.click()}
                    className="w-full h-8 text-xs gap-1.5 bg-background/80 border-indigo-500/30 hover:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                  >
                    {editCldUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cloud className="w-3.5 h-3.5" />
                    )}
                    {editCldUploading
                      ? `${isAr ? "جاري الرفع على Cloudinary..." : "Uploading..."} ${editCldProgress}%`
                      : isAr
                        ? "رفع فيديو على Cloudinary CDN واستبدال الرابط"
                        : "Upload video to Cloudinary CDN"}
                  </Button>
                  {editCldUploading && (
                    <div className="w-full bg-secondary rounded-full h-1.5 overflow-hidden mt-1.5">
                      <div
                        className="h-full bg-indigo-500 transition-all duration-200 rounded-full"
                        style={{ width: `${editCldProgress}%` }}
                      />
                    </div>
                  )}
                </div>

                {editVideoValidation && (
                  <div
                    className={`flex items-center gap-1.5 text-[11px] font-medium ${
                      editVideoValidation.isValid ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {editVideoValidation.isValid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{editVideoValidation.streamTypeLabel[isAr ? "ar" : "en"]}</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{editVideoValidation.error}</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-4 flex-wrap">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsReference}
                    onChange={(e) => setEditIsReference(e.target.checked)}
                    className="accent-amber-500"
                  />
                  {isAr ? "مرجع للمادة (مثبّت بالأعلى)" : "Course Reference"}
                </label>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsList}
                    onChange={(e) => setEditIsList(e.target.checked)}
                    className="accent-primary"
                  />
                  {isAr ? "قائمة منسدلة (Playlist)" : "Dropdown list"}
                </label>
              </div>

              {editIsList ? (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">
                    {isAr ? "محتوى القائمة" : "List Content"}
                  </label>
                  <textarea
                    value={editListContent}
                    onChange={(e) => setEditListContent(e.target.value)}
                    className="w-full bg-secondary/50 rounded-lg border border-input px-3 py-2 text-xs min-h-[120px]"
                  />
                </div>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">
                        {isAr ? "اسم عرض الملف" : "Display Name"}
                      </label>
                      <Input
                        value={editPdfDisplayName}
                        onChange={(e) => setEditPdfDisplayName(e.target.value)}
                        className="bg-secondary/50 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">
                        {isAr ? "السكشن" : "Section"}
                      </label>
                      <select
                        value={editSectionNumber}
                        onChange={(e) => setEditSectionNumber(e.target.value)}
                        className="w-full rounded-lg bg-secondary/50 border border-input px-3 py-2 text-xs"
                      >
                        <option value="all">{isAr ? "عام (جميع السكاشن)" : "All Sections"}</option>
                        {Array.from({ length: 18 }, (_, i) => String(i + 1)).map((n) => (
                          <option key={n} value={n}>
                            {isAr ? `سكشن ${n}` : `Section ${n}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {isAr ? "رابط خارجي" : "External Link"}
                    </label>
                    <Input
                      value={editExternalLink}
                      onChange={(e) => setEditExternalLink(e.target.value)}
                      className="bg-secondary/50 text-xs"
                      dir="ltr"
                      placeholder="https://..."
                    />
                  </div>

                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {isAr ? "ملحوظات" : "Notes"}
                    </label>
                    <textarea
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full bg-secondary/50 rounded-lg border border-input px-3 py-2 text-xs min-h-[56px]"
                    />
                  </div>

                  {editingMat.is_assignment && (
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          {isAr ? "رابط التسليم" : "Submission Link"}
                        </label>
                        <Input
                          value={editSubmissionLink}
                          onChange={(e) => setEditSubmissionLink(e.target.value)}
                          className="bg-secondary/50 text-xs"
                          dir="ltr"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          {isAr ? "الموعد النهائي" : "Deadline"}
                        </label>
                        <Input
                          type="datetime-local"
                          value={editDeadline}
                          onChange={(e) => setEditDeadline(e.target.value)}
                          className="bg-secondary/50 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-2 pt-2">
                <Button type="submit" disabled={editSaving} className="flex-1 gap-1.5">
                  <Save className="w-4 h-4" />
                  {editSaving
                    ? isAr
                      ? "جاري الحفظ..."
                      : "Saving..."
                    : isAr
                      ? "حفظ التعديلات"
                      : "Save Changes"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditingMat(null)}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── INLINE PREVIEW MODALS ─── */}
      {previewPdfMat && previewPdfMat.pdf_url && (
        <Suspense fallback={null}>
          <PdfViewerModal
            open={Boolean(previewPdfMat)}
            onOpenChange={(o) => !o && setPreviewPdfMat(null)}
            pdfUrl={normalizeLink(previewPdfMat.pdf_url) || previewPdfMat.pdf_url}
            title={previewPdfMat.title}
            displayName={previewPdfMat.pdf_display_name || undefined}
            materialId={previewPdfMat.id}
            course={courseMap.get(previewPdfMat.course_id)}
          />
        </Suspense>
      )}

      {previewVideoMat && (
        <Suspense fallback={null}>
          <VideoViewerModal
            open={Boolean(previewVideoMat)}
            onOpenChange={(o) => !o && setPreviewVideoMat(null)}
            videoUrl={previewVideoMat.url}
            title={previewVideoMat.title}
            displayName={previewVideoMat.displayName}
          />
        </Suspense>
      )}
    </div>
  );
};

export default AdminMaterialsExplorer;
