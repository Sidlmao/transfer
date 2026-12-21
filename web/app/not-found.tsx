import Link from "next/link";
export default function NotFound() {
  return (<><h1>Not found</h1><p>That school code is not in the official list. <Link href="/">Back to search</Link>.</p></>);
}
