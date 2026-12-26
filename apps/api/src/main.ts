import { existsSync } from "node:fs";
import { join } from "node:path";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Behind the deploy host's reverse proxy the socket address is the proxy's;
  // trusting one hop gives the per-client throttles the real client address.
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

  // An organization's logo travels as a (client-downsized) data URL.
  app.useBodyParser("json", { limit: "1mb" });

  app.setGlobalPrefix("api");

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const origins = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim());
  app.enableCors({ origin: origins, credentials: true });

  const config = new DocumentBuilder()
    .setTitle("تَنَافُسْ — Tanafos")
    .setDescription("منصّة تحكيم المسابقات القرآنية للجمعيات")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, config));

  serveWebApp(app);

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, "0.0.0.0");
  console.log(`API on http://localhost:${port}/api  ·  docs at /api/docs`);
}

/**
 * Serve the built web app (apps/web/dist) from this same server when it is
 * present — the production image ships it, so one service and one domain carry
 * both the dashboard and the API. Any non-API GET falls back to index.html so
 * client-side routes survive a refresh. In development the folder is usually
 * absent (Vite serves the app) and this is a no-op.
 */
function serveWebApp(app: NestExpressApplication): void {
  const dist = process.env.WEB_DIST ?? join(__dirname, "..", "..", "web", "dist");
  const index = join(dist, "index.html");
  if (!existsSync(index)) return;

  // Hashed assets are immutable; index.html must always be revalidated so a
  // new deploy is picked up on the next visit.
  app.useStaticAssets(join(dist, "assets"), {
    prefix: "/assets",
    immutable: true,
    maxAge: "365d",
  });
  app.useStaticAssets(dist, { index: false, maxAge: "1h" });

  const express = app.getHttpAdapter().getInstance();
  express.get(/^\/(?!api(?:\/|$)).*/, (_req: unknown, res: any) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(index);
  });
  console.log(`Web app served from ${dist}`);
}

void bootstrap();
