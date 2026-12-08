/**
 * share.productdoc.dev on Cloudflare: the D1 database, the R2 bucket, and one
 * Worker serving sign-in, the sharing API, and shared documents. productdoc.dev
 * itself stays on Vercel. `npm run cloud:dev` runs it locally;
 * `npm run cloud:deploy` provisions and deploys it. See cloud/README.md.
 */
import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

const ZONE = "productdoc.dev";
const DOMAIN = `share.${ZONE}`;
/**
 * Each shared document's preview build runs at <id>.productdoc-preview.dev: a domain apart from
 * productdoc.dev, so a preview's code can't act as share.productdoc.dev, set its cookies, or reach
 * another document's previews. The zone was bought in the same Cloudflare account; the stack reads it
 * and never creates or deletes it.
 */
const PREVIEW_ZONE = "productdoc-preview.dev";

const Database = Cloudflare.D1.Database("Database", {
  migrations: "./cloud/migrations",
});

const Documents = Cloudflare.R2.Bucket("Documents");

/** An OAuth app's credentials as Worker env, or nothing until both are set. */
const oauthApp = (prefix: "GOOGLE" | "GITHUB") =>
  Effect.gen(function* () {
    const id = yield* Config.option(Config.String(`${prefix}_CLIENT_ID`));
    const secret = yield* Config.option(
      Config.Redacted(`${prefix}_CLIENT_SECRET`),
    );
    if (Option.isNone(id) || Option.isNone(secret)) return {};
    return {
      [`${prefix}_CLIENT_ID`]: id.value,
      [`${prefix}_CLIENT_SECRET`]: secret.value,
    };
  });

export default Alchemy.Stack(
  "productdoc",
  {
    providers: Cloudflare.providers(),
    // Local development keeps its state on disk, so it needs no Cloudflare account.
    state: process.env.ALCHEMY_DEV ? Alchemy.localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV;

    // productdoc.dev's DNS is on Cloudflare, but the site and its other
    // subdomains stay on Vercel. Removing these from the stack would delete them.
    const zone = dev
      ? undefined
      : yield* Cloudflare.Zone.Zone("Zone", { name: ZONE });
    if (zone !== undefined) {
      yield* Cloudflare.DNS.Record("VercelApex", {
        zoneId: zone.zoneId,
        name: ZONE,
        type: "CNAME",
        content: "3a2a24b09f57c90b.vercel-dns-017.com",
      });
      yield* Cloudflare.DNS.Record("VercelWildcard", {
        zoneId: zone.zoneId,
        name: `*.${ZONE}`,
        type: "CNAME",
        content: "cname.vercel-dns-017.com",
      });
    }

    if (!dev) {
      const previewZone = Cloudflare.Zone.Zone.lookup({ name: PREVIEW_ZONE });
      // A proxied placeholder record, so Cloudflare answers for every subdomain and the route below sends it to the Worker.
      yield* Cloudflare.DNS.Record("PreviewWildcard", {
        zoneId: previewZone.zoneId,
        name: `*.${PREVIEW_ZONE}`,
        type: "AAAA",
        content: "100::",
        proxied: true,
      });
    }

    const authSecret = yield* Alchemy.makeRandom("BetterAuthSecret");
    // Local development signs in by email in place of Google and GitHub.
    const signIn: Record<string, string | Redacted.Redacted<string>> = dev
      ? { DEV_SIGN_IN: "1" }
      : { ...(yield* oauthApp("GOOGLE")), ...(yield* oauthApp("GITHUB")) };
    const adminToken = dev
      ? Redacted.make("dev-admin-token")
      : yield* Config.Redacted("PRODUCTDOC_ADMIN_TOKEN");

    const worker = yield* Cloudflare.Worker("Productdoc", {
      main: "./src/cloud/worker.ts",
      compatibility: { flags: ["nodejs_compat"], date: "2026-11-01" },
      assets: {
        directory: "./dist",
        // Hashed bundles skip the Worker: asset requests are free and uncounted.
        runWorkerFirst: ["/*", "!/assets/*"],
        htmlHandling: "none",
        notFoundHandling: "none",
      },
      // This record for share.productdoc.dev takes precedence over the wildcard.
      domain:
        zone === undefined ? undefined : { name: DOMAIN, zoneId: zone.zoneId },
      routes: dev
        ? undefined
        : [{ pattern: `*.${PREVIEW_ZONE}/*`, zoneName: PREVIEW_ZONE }],
      observability: { enabled: true },
      dev: { port: 8787 },
      env: {
        DB: Database,
        BLOBS: Documents,
        BETTER_AUTH_URL: Cloudflare.Worker.URL,
        // Locally, browsers send any *.localhost name to this machine, so each document still gets an origin of its own.
        PREVIEW_ORIGIN: dev
          ? "http://{id}.localhost:8787"
          : `https://{id}.${PREVIEW_ZONE}`,
        BETTER_AUTH_SECRET: authSecret,
        ADMIN_TOKEN: adminToken,
        ...signIn,
      },
    });
    return { url: worker.url };
  }),
);
