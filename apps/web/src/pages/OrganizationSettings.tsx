import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { OrgLogo } from "../components/Brand";
import {
  Banner,
  Button,
  Chip,
  ErrorState,
  Field,
  Icon,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from "../components/ui";
import { useDeleteOrganization, useUpdateOrganization } from "../hooks";
import { apiErrorMessage } from "../lib/api";
import { useOrg } from "../lib/orgContext";
import {
  DEFAULT_THEME,
  FONTS,
  FONT_KEYS,
  PRESETS,
  RADII,
  ensureFont,
  isHex,
  resolveTheme,
  themeVariables,
  useApplyTheme,
  type FontKey,
  type OrgTheme,
  type RadiusKey,
} from "../lib/theme";
import type { Organization } from "../types";

const LOGO_SIZE = 256;

/**
 * Fit an uploaded image inside a 256px square and re-encode it, so whatever the
 * source weighs, the logo saved with the association is a few dozen kilobytes.
 */
async function fileToLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
    throw new Error("اختر صورة بصيغة PNG أو JPEG أو WebP");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("تعذّرت قراءة الصورة"));
      img.src = url;
    });
    const scale = Math.min(1, LOGO_SIZE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذّرت معالجة الصورة");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.88);
    // Browsers without WebP encoding silently return PNG — that is fine too.
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-outline-variant py-7 first:border-t-0 first:pt-0">
      <h2 className="font-headline-md text-xl text-on-surface">{title}</h2>
      {hint ? (
        <p className="mt-1 font-body-md text-sm text-on-surface-variant">{hint}</p>
      ) : null}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-outline bg-surface-container-lowest p-1"
        />
        <Input
          dir="ltr"
          value={text}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const next = e.target.value.trim();
            setText(next);
            if (isHex(next)) onChange(next.toLowerCase());
          }}
          onBlur={() => setText(value)}
          className="tabular min-h-[44px] w-32 text-start"
        />
      </div>
    </Field>
  );
}

function FontField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FontKey;
  onChange: (value: FontKey) => void;
}) {
  return (
    <Field label={label}>
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value as FontKey)}
        className="min-h-[44px]"
      >
        {FONT_KEYS.map((key) => (
          <option key={key} value={key}>
            {FONTS[key].label} — {FONTS[key].family}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * What the association's people will see, repainted on every change: a slice of
 * the back-office and the card a judge is handed. Scoped to the draft theme, so
 * nothing outside this frame changes until the identity is saved.
 */
function Preview({
  name,
  logo,
  theme,
}: {
  name: string;
  logo: string | null;
  theme: OrgTheme;
}) {
  const organization = { name: name || "اسم الجمعية", logo };
  return (
    <div
      style={themeVariables(theme) as CSSProperties}
      className="overflow-hidden rounded-2xl border border-outline-variant bg-background font-body-md text-on-surface"
    >
      <div className="flex">
        <div className="flex w-[38%] flex-col gap-3 bg-ink p-4 text-on-ink">
          <div className="flex items-center gap-2">
            <OrgLogo organization={organization} className="h-9 w-9 text-sm" />
            <span className="min-w-0 truncate font-headline-md text-sm">
              {organization.name}
            </span>
          </div>
          <div className="mt-1 flex flex-col gap-1 text-xs">
            <span className="relative rounded-full bg-on-ink/[0.11] px-3 py-2 before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-pill before:bg-accent">
              المسابقات
            </span>
            <span className="px-3 py-2 text-on-ink/70">المشاركون</span>
            <span className="px-3 py-2 text-on-ink/70">المحكّمون</span>
          </div>
        </div>

        <div className="dotted-bg flex-1 p-4">
          <p className="font-headline-lg text-xl">المسابقة السنوية</p>
          <p className="mt-1 text-xs text-on-surface-variant">
            ثلاثة أصناف، من حزبين إلى ستّين حزبًا
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip className="bg-primary-container text-on-primary">نشطة</Chip>
            <Chip className="bg-accent-container text-on-accent-container">
              الأوّل: 97.5
            </Chip>
          </div>
          <div className="mt-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-3">
            <div className="flex items-center justify-between text-sm">
              <span>مريم بنت أحمد</span>
              <span className="tabular font-semibold text-primary">58.25</span>
            </div>
            <div className="mt-2 h-1.5 rounded-pill bg-surface-container-high">
              <div className="h-full w-[82%] rounded-pill bg-primary" />
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <span className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-on-primary">
              اعتماد النتيجة
            </span>
            <span className="rounded-full border border-outline px-4 py-2 text-xs">
              حفظ كمسودّة
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Editor({ organization }: { organization: Organization }) {
  const update = useUpdateOrganization(organization.id);
  const remove = useDeleteOrganization();
  const { select, currentId } = useOrg();
  const navigate = useNavigate();
  const location = useLocation();
  const fileInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(organization.name);
  const [place, setPlace] = useState(organization.location ?? "");
  const [description, setDescription] = useState(organization.description ?? "");
  const [logo, setLogo] = useState<string | null>(organization.logo);
  const [theme, setTheme] = useState<Required<OrgTheme>>(() =>
    resolveTheme(organization.theme),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const justCreated = Boolean(
    (location.state as { created?: boolean } | null)?.created,
  );

  // Faces picked in the editor must be loaded for the preview to show them.
  useEffect(() => {
    ensureFont(theme.headingFont);
    ensureFont(theme.bodyFont);
  }, [theme.headingFont, theme.bodyFont]);

  const dirty = useMemo(
    () =>
      name !== organization.name ||
      place !== (organization.location ?? "") ||
      description !== (organization.description ?? "") ||
      logo !== organization.logo ||
      JSON.stringify(theme) !== JSON.stringify(resolveTheme(organization.theme)),
    [name, place, description, logo, theme, organization],
  );

  function patchTheme(patch: Partial<OrgTheme>) {
    setSaved(false);
    setTheme((current) => ({ ...current, ...patch }) as Required<OrgTheme>);
  }

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setLogo(await fileToLogo(file));
      setSaved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّرت قراءة الصورة");
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        name: name.trim(),
        location: place.trim(),
        description: description.trim(),
        logo,
        theme,
      });
      setSaved(true);
    } catch (err) {
      setError(apiErrorMessage(err, "تعذّر حفظ التغييرات"));
    }
  }

  async function destroy() {
    try {
      await remove.mutateAsync(organization.id);
      if (currentId === organization.id) select(null);
      navigate("/organizations", { replace: true });
    } catch (err) {
      setConfirmDelete(false);
      setError(apiErrorMessage(err, "تعذّر حذف الجمعية"));
    }
  }

  return (
    <form onSubmit={save}>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/organizations"
          className="flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
          aria-label="العودة إلى جمعياتي"
        >
          <Icon name="arrow_forward" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-headline-lg text-3xl text-on-surface">
          {organization.name}
        </h1>
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px]"
          onClick={() => {
            select(organization.id);
            navigate("/");
          }}
        >
          فتح لوحة الجمعية
        </Button>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        {justCreated && !saved ? (
          <Banner tone="success">
            أُنشئت الجمعية. أضف شعارها واختر ألوانها، ثم احفظ.
          </Banner>
        ) : null}
        {error ? (
          <Banner tone="error" onDismiss={() => setError(null)}>
            {error}
          </Banner>
        ) : null}
        {saved ? <Banner tone="success">حُفظت هوية الجمعية.</Banner> : null}
      </div>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div>
          <Section title="البيانات">
            <div className="flex items-center gap-4">
              <OrgLogo
                organization={{ name, logo }}
                className="h-20 w-20 border border-outline-variant text-3xl"
              />
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    icon="upload"
                    onClick={() => fileInput.current?.click()}
                  >
                    {logo ? "تغيير الشعار" : "رفع الشعار"}
                  </Button>
                  {logo ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setLogo(null);
                        setSaved(false);
                      }}
                    >
                      إزالة
                    </Button>
                  ) : null}
                </div>
                <p className="font-body-md text-xs text-on-surface-variant">
                  PNG أو JPEG أو WebP. يُصغَّر تلقائيًا، ويُفضَّل أن يكون مربّعًا.
                </p>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void pickLogo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>

            <Field label="اسم الجمعية" htmlFor="name">
              <Input
                id="name"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
                className="min-h-[44px]"
              />
            </Field>
            <Field label="المدينة أو المقرّ" htmlFor="place">
              <Input
                id="place"
                maxLength={120}
                value={place}
                onChange={(e) => {
                  setPlace(e.target.value);
                  setSaved(false);
                }}
                className="min-h-[44px]"
              />
            </Field>
            <Field label="نبذة قصيرة" htmlFor="description">
              <Textarea
                id="description"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setSaved(false);
                }}
              />
            </Field>
          </Section>

          <Section
            title="الألوان"
            hint="لونان فقط: الأساسي للأزرار والعناوين، ولون التمييز للإبراز. بقية الدرجات تُشتقّ منهما."
          >
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const active =
                  theme.primary === preset.primary && theme.accent === preset.accent;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      patchTheme({ primary: preset.primary, accent: preset.accent })
                    }
                    className={[
                      "flex min-h-[44px] items-center gap-2 rounded-full border px-3 font-label-md text-sm transition-colors",
                      active
                        ? "border-primary bg-surface-container text-on-surface"
                        : "border-outline-variant text-on-surface-variant hover:border-outline",
                    ].join(" ")}
                  >
                    <span className="flex h-5 w-5 overflow-hidden rounded-pill border border-black/10">
                      <span className="flex-[2]" style={{ background: preset.primary }} />
                      <span className="flex-1" style={{ background: preset.accent }} />
                    </span>
                    {preset.name}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-6">
              <ColorField
                label="اللون الأساسي"
                value={theme.primary}
                onChange={(primary) => patchTheme({ primary })}
              />
              <ColorField
                label="لون التمييز"
                value={theme.accent}
                onChange={(accent) => patchTheme({ accent })}
              />
            </div>
          </Section>

          <Section title="الخطوط والزوايا">
            <div className="grid gap-5 sm:grid-cols-2">
              <FontField
                label="خطّ العناوين"
                value={theme.headingFont}
                onChange={(headingFont) => patchTheme({ headingFont })}
              />
              <FontField
                label="خطّ النصوص"
                value={theme.bodyFont}
                onChange={(bodyFont) => patchTheme({ bodyFont })}
              />
            </div>
            <Field label="استدارة الزوايا">
              <div className="grid max-w-sm grid-cols-3 gap-1 rounded-full bg-surface-container p-1">
                {(Object.keys(RADII) as RadiusKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={theme.radius === key}
                    onClick={() => patchTheme({ radius: key })}
                    className={[
                      "min-h-[40px] rounded-full font-label-md text-sm transition-colors",
                      theme.radius === key
                        ? "bg-surface-container-lowest text-primary shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface",
                    ].join(" ")}
                  >
                    {RADII[key].label}
                  </button>
                ))}
              </div>
            </Field>
            <div>
              <Button
                type="button"
                variant="ghost"
                icon="restart_alt"
                onClick={() => patchTheme(DEFAULT_THEME)}
              >
                استرجاع هوية تنافس الافتراضية
              </Button>
            </div>
          </Section>

          {organization.role === "OWNER" ? (
            <Section
              title="حذف الجمعية"
              hint="لا يمكن حذف جمعية ما دامت لها مسابقات. احذف مسابقاتها أولًا."
            >
              <div>
                <Button
                  type="button"
                  variant="outline"
                  icon="delete"
                  className="border-error text-error hover:bg-error-container"
                  onClick={() => setConfirmDelete(true)}
                >
                  حذف هذه الجمعية
                </Button>
              </div>
            </Section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <p className="mb-3 font-label-md text-sm font-medium text-on-surface-variant">
            معاينة مباشرة
          </p>
          <Preview name={name} logo={logo} theme={theme} />
          <p className="mt-3 font-body-md text-xs leading-6 text-on-surface-variant">
            تظهر هذه الهوية في لوحة الجمعية وفي واجهة المحكّمين المدعوّين إلى
            مسابقاتها.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <Button
              type="submit"
              loading={update.isPending}
              disabled={!dirty}
              className="min-h-[46px] flex-1"
            >
              حفظ الهوية
            </Button>
          </div>
        </aside>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="حذف الجمعية"
      >
        <p className="font-body-md leading-7 text-on-surface">
          سيُحذف «{organization.name}» ومحكّموها نهائيًا. لا يمكن التراجع عن هذا
          الإجراء.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
            إلغاء
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={remove.isPending}
            onClick={() => void destroy()}
          >
            حذف الجمعية
          </Button>
        </div>
      </Modal>
    </form>
  );
}

export function OrganizationSettingsPage() {
  useApplyTheme(null);
  const { id } = useParams();
  const { organizations, isLoading, isError } = useOrg();
  const organization = organizations.find((o) => o.id === id);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (isError || !organization) {
    return (
      <div>
        <ErrorState message="هذه الجمعية غير موجودة، أو لا تملك صلاحية تعديلها." />
        <div className="text-center">
          <Link to="/organizations" className="font-medium text-primary hover:underline">
            العودة إلى جمعياتي
          </Link>
        </div>
      </div>
    );
  }
  // Keyed so switching association resets the draft.
  return <Editor key={organization.id} organization={organization} />;
}
