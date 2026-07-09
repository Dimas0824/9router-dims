import KeyUsageClient from "./KeyUsageClient";

export const metadata = {
  title: "API Key Usage - 9Router",
  description: "View API key quota, expiry, and available models.",
};

export default function KeyUsagePage() {
  return <KeyUsageClient />;
}
