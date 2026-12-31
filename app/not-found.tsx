import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p className="mt-2"><Link href="/" className="text-action underline">Go to Cases</Link></p>
    </>
  );
}
