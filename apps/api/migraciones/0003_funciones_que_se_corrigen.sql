CREATE TABLE "accesos_usados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"creado_por" uuid,
	"creado" timestamp with time zone,
	"usado" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accesos" ADD COLUMN "creado_por" uuid;--> statement-breakpoint
ALTER TABLE "accesos" ADD COLUMN "creado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "pagada" date;--> statement-breakpoint
ALTER TABLE "facturas" ADD COLUMN "forma_pago" text;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD COLUMN "equipo_id" uuid;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD COLUMN "motivo_descarte" text;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD COLUMN "visita_id" uuid;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD COLUMN "nota" text;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "clave_puesta" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "trabajada" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "cancelada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "motivo_cancelada" text;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "sistema_inicial" jsonb;--> statement-breakpoint
ALTER TABLE "accesos_usados" ADD CONSTRAINT "accesos_usados_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accesos_usados" ADD CONSTRAINT "accesos_usados_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accesos_usados_usuario_id_index" ON "accesos_usados" USING btree ("usuario_id");--> statement-breakpoint
ALTER TABLE "accesos" ADD CONSTRAINT "accesos_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hallazgos" ADD CONSTRAINT "hallazgos_equipo_id_equipos_id_fk" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Datos de antes. No se sabe qué cuentas llegaron a poner su clave: se dan todas por puestas, así que el enlace para
-- una de ellas solo lo crea un administrador.
UPDATE "usuarios" SET "clave_puesta" = now();--> statement-breakpoint
-- Lo ya empezado puede tener trabajo anotado: no se mueve.
UPDATE "visitas" SET "trabajada" = true WHERE "estado" <> 'programada';--> statement-breakpoint
UPDATE "visitas" SET "cambios" = (
	SELECT jsonb_agg(c.cambio || jsonb_build_object('id', gen_random_uuid()) ORDER BY c.n)
	FROM jsonb_array_elements("visitas"."cambios") WITH ORDINALITY AS c(cambio, n)
) WHERE jsonb_array_length("cambios") > 0;--> statement-breakpoint
UPDATE "solicitudes" SET "visita_id" = "v"."id" FROM "visitas" AS "v" WHERE "v"."solicitud_id" = "solicitudes"."id";--> statement-breakpoint
-- Las que se quedaron «enviadas» por salir la visita de su aviso: resueltas si ya se cerró, enlazadas si está abierta.
UPDATE "solicitudes" SET "estado" = 'cerrada', "visita_id" = "v"."id" FROM "visitas" AS "v"
WHERE "solicitudes"."estado" <> 'cerrada' AND "solicitudes"."tipo" NOT IN ('expansion', 'otro')
	AND "v"."alerta_id" = "solicitudes"."alerta_id" AND "v"."estado" = 'cerrada' AND "v"."cerrada" > "solicitudes"."creada";--> statement-breakpoint
UPDATE "solicitudes" SET "estado" = 'en_proceso', "visita_id" = "v"."id" FROM "visitas" AS "v"
WHERE "solicitudes"."estado" <> 'cerrada' AND "solicitudes"."visita_id" IS NULL AND "solicitudes"."tipo" NOT IN ('expansion', 'otro')
	AND "v"."alerta_id" = "solicitudes"."alerta_id" AND "v"."estado" IN ('programada', 'en_curso', 'pendiente_validacion');--> statement-breakpoint
-- Lo anotado en el paso del inversor es del inversor, si solo hay uno.
UPDATE "hallazgos" SET "equipo_id" = "e"."id" FROM "visitas" AS "v", "equipos" AS "e"
WHERE "hallazgos"."visita_id" = "v"."id" AND "e"."sistema_id" = "v"."sistema_id" AND "e"."tipo" = 'inversor' AND "e"."retirado" IS NULL
	AND "hallazgos"."campo" IN ('sin_fallas', 'sin_ruido_olor', 'temp_inversor')
	AND (SELECT count(*) FROM "equipos" AS "x" WHERE "x"."sistema_id" = "v"."sistema_id" AND "x"."tipo" = 'inversor' AND "x"."retirado" IS NULL) = 1;
