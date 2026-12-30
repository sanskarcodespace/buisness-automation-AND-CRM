import "./identity.css";
import "./style.css";
import { brand } from "./data";
export const metadata = {
  title: brand + " — AI Business Automation & CRM",
  description:
    "Explore text automation, a visual chatbot builder and a shared sales inbox for growing businesses.",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
