import { env } from "../../config/env.js";
import { arbeitnowProvider } from "./arbeitnow.js";
import { greenhouseProvider } from "./greenhouse.js";
import { infoparkProvider } from "./infopark.js";
import { leverProvider } from "./lever.js";
import { remotiveProvider } from "./remotive.js";
import type { JobProvider } from "./types.js";

export function getActiveProviders(): JobProvider[] {
  const providers: JobProvider[] = [
    infoparkProvider,
    arbeitnowProvider,
    greenhouseProvider,
    leverProvider,
  ];

  if (env.REMOTIVE_ENABLED) {
    providers.push(remotiveProvider);
  }

  return providers;
}

export {
  arbeitnowProvider,
  greenhouseProvider,
  infoparkProvider,
  leverProvider,
  remotiveProvider,
};
export type { JobProvider, NormalizedJob } from "./types.js";
