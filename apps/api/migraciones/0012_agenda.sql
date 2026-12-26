CREATE TABLE "ausencias" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "descartes" (
	"id" text PRIMARY KEY NOT NULL,
	"sistema_id" uuid NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"quien" text NOT NULL,
	"nota" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hechos_visita" (
	"id" uuid PRIMARY KEY NOT NULL,
	"visita_id" uuid NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"que" text NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"resueltos" jsonb,
	"nota" text,
	"recibido" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visitas" ALTER COLUMN "programada" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "alertas" ADD COLUMN "reabierta" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "base_latitud" double precision;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "base_longitud" double precision;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "semana" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "dia" date;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "orden" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "dicho_desde" integer;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "dicho_hasta" integer;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "confirmada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "confirmada_por" text;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "motivos" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "sigue" uuid;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "acompanan" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "deja" jsonb;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "tuvieron" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "descartes" ADD CONSTRAINT "descartes_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hechos_visita" ADD CONSTRAINT "hechos_visita_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hechos_visita" ADD CONSTRAINT "hechos_visita_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ausencias_tecnico_id_index" ON "ausencias" USING btree ("tecnico_id");--> statement-breakpoint
CREATE INDEX "descartes_sistema_id_index" ON "descartes" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "hechos_visita_visita_id_index" ON "hechos_visita" USING btree ("visita_id");--> statement-breakpoint
CREATE INDEX "hechos_visita_cuando_index" ON "hechos_visita" USING btree ("cuando");--> statement-breakpoint
-- ── Las visitas que ya había. No se borra nada: `programada` se queda, y ya no se escribe ──
-- El día y el orden salen de su fecha: el minuto conserva el orden que tenían.
UPDATE "visitas" SET
	"dia" = ("programada" AT TIME ZONE 'America/Santo_Domingo')::date,
	"orden" = extract(hour FROM "programada" AT TIME ZONE 'America/Santo_Domingo') * 60 + extract(minute FROM "programada" AT TIME ZONE 'America/Santo_Domingo');--> statement-breakpoint
-- Las abiertas sin técnico, con el del sistema.
UPDATE "visitas" v SET "tecnico_id" = (
	SELECT a."tecnico_id" FROM "asignaciones" a JOIN "usuarios" u ON u."id" = a."tecnico_id" WHERE a."sistema_id" = v."sistema_id" ORDER BY u."nombre" LIMIT 1
) WHERE v."tecnico_id" IS NULL AND v."estado" IN ('programada', 'en_curso', 'pendiente_validacion');--> statement-breakpoint
-- La preventiva a más de dos semanas la puso el sistema, no una persona: su fecha pasa a ser la del próximo mantenimiento.
UPDATE "visitas" u SET "proxima" = p."dia"
FROM (SELECT "sistema_id", min("dia") AS "dia" FROM "visitas" WHERE "estado" = 'programada' AND "tipo" = 'preventiva' AND "programada" > now() + interval '14 days' GROUP BY "sistema_id") p
WHERE u."id" = (SELECT x."id" FROM "visitas" x WHERE x."sistema_id" = p."sistema_id" AND x."estado" = 'cerrada' ORDER BY (x."tipo" <> 'correctiva') DESC, x."cerrada" DESC LIMIT 1);--> statement-breakpoint
-- Ella queda deshecha (cancelada sin motivo): cuando toque, el mantenimiento sale solo por agendar. Si alguien ya le puso algo, sigue abierta y sin día.
UPDATE "visitas" v SET "estado" = 'cancelada', "cancelada" = now(), "motivo_cancelada" = NULL, "dia" = NULL
WHERE "estado" = 'programada' AND "tipo" = 'preventiva' AND "programada" > now() + interval '14 days'
	AND NOT "trabajada" AND "llevar" IS NULL AND "duracion_min" IS NULL AND coalesce("motivo", '') IN ('', 'Mantenimiento periódico') AND "alerta_id" IS NULL AND "solicitud_id" IS NULL AND "hallazgo_id" IS NULL
	AND NOT EXISTS (SELECT 1 FROM "solicitudes" s WHERE s."visita_id" = v."id");--> statement-breakpoint
UPDATE "visitas" SET "dia" = NULL, "orden" = 0 WHERE "estado" = 'programada' AND "tipo" = 'preventiva' AND "programada" > now() + interval '14 days';--> statement-breakpoint
-- Por qué se iba a cada una de las abiertas: su aviso, sus solicitudes, su reparación o el mantenimiento. Sin nada de eso, ella misma.
UPDATE "visitas" v SET "motivos" = coalesce((
	SELECT jsonb_agg(m."id" ORDER BY m."id") FROM (
		SELECT 'alerta:' || a."id" || ':' || a."gravedad" || ':0' AS "id" FROM "alertas" a WHERE a."id" = v."alerta_id"
		UNION SELECT 'solicitud:' || s."id" FROM "solicitudes" s WHERE s."id" = v."solicitud_id" OR (s."visita_id" = v."id" AND s."estado" = 'en_proceso')
		UNION SELECT coalesce((SELECT 'cotizacion:' || c."id" FROM "cotizaciones" c WHERE c."hallazgo_id" = h."id" AND c."estado" = 'aceptada' ORDER BY c."numero" DESC LIMIT 1), 'hallazgo:' || h."id")
			FROM "hallazgos" h WHERE h."id" = v."hallazgo_id"
		UNION SELECT 'mantenimiento:' || v."sistema_id" || ':' || u."dia" FROM (
			SELECT coalesce(x."proxima", ((x."cerrada" AT TIME ZONE 'America/Santo_Domingo')::date + interval '6 months')::date) AS "dia" FROM "visitas" x
			WHERE x."sistema_id" = v."sistema_id" AND x."estado" = 'cerrada' ORDER BY (x."tipo" <> 'correctiva') DESC, x."cerrada" DESC LIMIT 1
		) u WHERE v."tipo" = 'preventiva'
	) m
), jsonb_build_array('visita:' || v."id")) WHERE v."estado" IN ('programada', 'en_curso', 'pendiente_validacion');--> statement-breakpoint
-- Lo que ya pasó: cuándo se llegó y cuándo se terminó. Las cerradas, solo las del último mes, que son las que la agenda enseña.
INSERT INTO "hechos_visita" ("id", "visita_id", "tecnico_id", "que", "cuando", "resueltos", "recibido")
SELECT gen_random_uuid(), "id", "tecnico_id", 'llegue', least("empezada", "enviada", "cerrada", now()), NULL, now() FROM "visitas"
WHERE "tecnico_id" IS NOT NULL AND "empezada" IS NOT NULL AND ("estado" IN ('en_curso', 'pendiente_validacion') OR ("estado" = 'cerrada' AND "cerrada" > now() - interval '31 days'));--> statement-breakpoint
INSERT INTO "hechos_visita" ("id", "visita_id", "tecnico_id", "que", "cuando", "resueltos", "recibido")
SELECT gen_random_uuid(), "id", "tecnico_id", 'llegue', least("programada", "enviada", "cerrada", now()), NULL, now() FROM "visitas"
WHERE "tecnico_id" IS NOT NULL AND "empezada" IS NULL AND "estado" IN ('en_curso', 'pendiente_validacion');--> statement-breakpoint
INSERT INTO "hechos_visita" ("id", "visita_id", "tecnico_id", "que", "cuando", "resueltos", "recibido")
SELECT gen_random_uuid(), "id", "tecnico_id", 'termine',
	coalesce("enviada", "cerrada", least(now(), "programada" + coalesce("duracion_min", CASE "tipo" WHEN 'preventiva' THEN 90 WHEN 'correctiva' THEN 120 ELSE 240 END) * interval '1 minute')),
	"motivos", now() FROM "visitas"
WHERE "tecnico_id" IS NOT NULL AND ("estado" = 'pendiente_validacion' OR ("estado" = 'cerrada' AND "cerrada" > now() - interval '31 days'));
