import { unavailableResponse } from "@/lib/session";

export function GET() {
  return unavailableResponse("/jobs");
}
