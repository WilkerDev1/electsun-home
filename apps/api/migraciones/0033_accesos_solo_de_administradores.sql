ALTER TABLE "usuarios" ADD COLUMN "da_accesos" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Las cuentas de oficina que ya había eran las que daban y quitaban accesos: siguen haciéndolo.
UPDATE "usuarios" SET "da_accesos" = true WHERE "rol" = 'administrador';
