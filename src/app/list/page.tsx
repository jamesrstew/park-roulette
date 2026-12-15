import type { Metadata } from "next";
import { Suspense } from "react";
import { BucketList } from "@/components/list/BucketList";
import { CrayonLoading } from "@/components/Loading";
import { getBucketList, getMe } from "@/lib/data";
import { seasonMonth } from "@/lib/season-month";

export const metadata: Metadata = { title: "The Bucket List" };

async function List() {
  const me = await getMe();
  const parks = await getBucketList(me);
  return <BucketList parks={parks} signedIn={!!me} month={seasonMonth()} />;
}

export default function ListPage() {
  return (
    <Suspense fallback={<CrayonLoading label="Unrolling the list…" />}>
      <List />
    </Suspense>
  );
}
