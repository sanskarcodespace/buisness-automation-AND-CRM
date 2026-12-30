import type { Line } from "./bot-model";
export const priorities = ["Low", "Normal", "High", "Urgent"] as const;
export const statuses = ["Open", "Pending", "Resolved"] as const;
export const channels = [
  "Website",
  "WhatsApp",
  "Instagram",
  "Messenger",
  "Email",
] as const;
export type Upload = { name: string; content: string };
export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  stage: string;
};
export type Summary = {
  id: string;
  channel: string;
  name: string;
  botName: string;
  assignee: string | null;
  priority: string;
  status: string;
  labels: string[];
  state: string;
  modified: string;
  unread: number;
  inbound: number;
  last: string;
};
export type Detail = Summary & {
  messages: Line[];
  notes: { author: string; text: string; at: string }[];
  customer: Customer | null;
};
export type Snippet = { id: string; title: string; body: string };
export type Mailbox = {
  rows: Summary[];
  total: number;
  unread: number;
  selected: Detail | null;
  snippets: Snippet[];
};
export const extensions = ".txt,.pdf,.png,.jpg,.jpeg";
export async function encodeFile(file: File): Promise<Upload> {
  if (
    !file.size ||
    file.size > 512000 ||
    !/\.(pdf|png|jpe?g|txt)$/i.test(file.name)
  )
    throw Error("Choose a PDF, TXT, PNG or JPEG up to 500 KB.");
  return {
    name: file.name,
    content: await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(Error("File read failed."));
      reader.readAsDataURL(file);
    }),
  };
}
export function downloadFile({ name, content }: Upload) {
  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], {
      type: "application/octet-stream",
    }),
  );
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function messageTime(value: string, zone: string) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
