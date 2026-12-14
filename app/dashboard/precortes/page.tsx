import { getPrecutBoard } from "./actions";
import { PrecortesClient } from "./precortes-client";

export default async function PrecortesPage() {
  const result = await getPrecutBoard();

  return (
    <div className="space-y-6">
      <PrecortesClient result={result} />
    </div>
  );
}
