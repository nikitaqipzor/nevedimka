import Link from "next/link";
import { PhotoForX } from "@/components/PhotoForX";

export default function ManualXPage() {
  return (
    <div className="space-y-4 px-5 pb-6 pt-6">
      <Link href="/studio" className="text-sm text-ink-dim">← Студия</Link>
      <h1 className="text-xl font-semibold text-ink">Фото и подпись для X</h1>
      <PhotoForX />
    </div>
  );
}
