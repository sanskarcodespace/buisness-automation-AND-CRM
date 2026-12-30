import Chat from "../../studio/chat";
export const metadata = { robots: { index: false, follow: false } };
export default async function Widget({
  params,
}: {
  params: Promise<{ bot: string }>;
}) {
  return (
    <div style={{ height: "100dvh" }}>
      <Chat bot={(await params).bot} />
    </div>
  );
}
