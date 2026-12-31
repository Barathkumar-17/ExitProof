import { getCaseService } from "../src/services";
export const dynamic = "force-dynamic";
// Placeholder that proves the web app can reach CaseService. Navin replaces it.
export default async function Home() {
  const cases = await getCaseService().list();
  return <main className="p-8"><h1>ExitProof</h1><p>{cases.length} sample cases ready</p></main>;
}
