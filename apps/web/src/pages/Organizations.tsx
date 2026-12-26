import { useState, type CSSProperties, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toDisplayDigits } from "@tahkeem/shared";
import { OrgLogo } from "../components/Brand";
import {
  Banner,
  Button,
  ErrorState,
  Field,
  Icon,
  Input,
  Modal,
  Skeleton,
  Textarea,
} from "../components/ui";
import { useCreateOrganization } from "../hooks";
import { apiErrorMessage } from "../lib/api";
import { useOrg } from "../lib/orgContext";
import { themeVariables, useApplyTheme } from "../lib/theme";
import type { Organization } from "../types";

function count(value: number, one: string, many: string): string {
  return `${toDisplayDigits(value)} ${value === 1 ? one : many}`;
}

/**
 * One association, shown in its own colours: the row's variables are scoped to
 * its theme, so the list previews each identity side by side.
 */
function OrganizationRow({
  organization,
  onEnter,
}: {
  organization: Organization;
  onEnter: () => void;
}) {
  return (
    <li
      style={themeVariables(organization.theme) as CSSProperties}
      className="group relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 ps-7 transition-colors hover:border-primary sm:flex-row sm:items-center"
    >
      {/* The association's colours, as a spine on the leading edge. */}
      <span aria-hidden className="absolute inset-y-0 start-0 flex w-2 flex-col">
        <span className="flex-[3] bg-primary" />
        <span className="flex-1 bg-accent" />
      </span>

      <OrgLogo organization={organization} className="h-14 w-14 text-xl" />

      <div className="min-w-0 flex-1">
        <h2 className="truncate font-headline-md text-xl text-on-surface">
          {organization.name}
        </h2>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-body-md text-sm text-on-surface-variant">
          {organization.location ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="location_on" className="text-[18px]" />
              {organization.location}
            </span>
          ) : null}
          <span>{count(organization._count.competitions, "مسابقة", "مسابقات")}</span>
          <span>{count(organization._count.judges, "محكّم", "محكّمين")}</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={`/organizations/${organization.id}/settings`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-outline px-4 font-label-md text-sm font-medium text-on-surface hover:bg-surface-container"
        >
          <Icon name="palette" className="text-[20px]" />
          الهوية والبيانات
        </Link>
        <Button className="min-h-[44px]" onClick={onEnter}>
          فتح لوحة الجمعية
        </Button>
      </div>
    </li>
  );
}

function CreateOrganizationModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const create = useCreateOrganization();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", location: "", description: "" });
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const organization = await create.mutateAsync({
        name: form.name.trim(),
        location: form.location.trim() || undefined,
        description: form.description.trim() || undefined,
      });
      setForm({ name: "", location: "", description: "" });
      onClose();
      // Straight to its identity: logo and colours are the natural next step.
      navigate(`/organizations/${organization.id}/settings`, {
        state: { created: true },
      });
    } catch (err) {
      setError(apiErrorMessage(err, "تعذّر إنشاء الجمعية"));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="جمعية جديدة">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="اسم الجمعية" htmlFor="org-name">
          <Input
            id="org-name"
            required
            minLength={2}
            maxLength={120}
            autoFocus
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="مثال: جمعية الإمام نافع لتحفيظ القرآن"
            className="min-h-[44px]"
          />
        </Field>
        <Field label="المدينة أو المقرّ" htmlFor="org-location">
          <Input
            id="org-location"
            maxLength={120}
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="min-h-[44px]"
          />
        </Field>
        <Field label="نبذة قصيرة" htmlFor="org-description" hint="اختيارية">
          <Textarea
            id="org-description"
            rows={3}
            maxLength={500}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" loading={create.isPending}>
            إنشاء الجمعية
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function OrganizationsPage() {
  useApplyTheme(null);
  const { organizations, isLoading, isError, select } = useOrg();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  function enter(organization: Organization) {
    select(organization.id);
    navigate("/");
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline-lg text-4xl text-on-surface">جمعياتي</h1>
          <p className="mt-2 max-w-xl font-body-md text-on-surface-variant">
            لكل جمعية مسابقاتها ولجنة تحكيمها وهويتها الخاصة. اختر جمعية لفتح
            لوحتها.
          </p>
        </div>
        {organizations.length > 0 ? (
          <Button icon="add" className="min-h-[44px]" onClick={() => setCreating(true)}>
            جمعية جديدة
          </Button>
        ) : null}
      </div>

      <div className="mt-8">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : isError ? (
          <ErrorState message="تعذّر تحميل الجمعيات. تحقّق من الاتصال ثم أعد المحاولة." />
        ) : organizations.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-outline bg-surface-container-lowest px-6 py-14 text-center">
            <h2 className="font-headline-md text-2xl text-on-surface">
              ابدأ بإضافة جمعيتك
            </h2>
            <p className="mx-auto mt-2 max-w-md font-body-md leading-7 text-on-surface-variant">
              الجمعية هي البيت الذي تُنظَّم تحته المسابقات. أضف اسمها الآن، ثم
              شعارها وألوانها، وبعدها أنشئ أول مسابقة.
            </p>
            <Button
              icon="add"
              className="mt-6 min-h-[46px]"
              onClick={() => setCreating(true)}
            >
              إضافة جمعية
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {organizations.map((organization) => (
              <OrganizationRow
                key={organization.id}
                organization={organization}
                onEnter={() => enter(organization)}
              />
            ))}
          </ul>
        )}
      </div>

      <CreateOrganizationModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
