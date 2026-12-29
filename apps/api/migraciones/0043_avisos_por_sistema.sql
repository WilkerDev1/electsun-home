CREATE TABLE "avisos_ajustes" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"general" jsonb,
	"mios" jsonb,
	"noche" jsonb DEFAULT '{"desde":1260,"hasta":420}'::jsonb,
	"pausa" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "avisos_grupos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"de" text NOT NULL,
	"tipo" text,
	"provincia" text,
	"tecnico_id" uuid,
	"regla" jsonb NOT NULL,
	"creado" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "avisos_grupos_sistemas" (
	"grupo_id" uuid NOT NULL,
	"sistema_id" uuid NOT NULL,
	CONSTRAINT "avisos_grupos_sistemas_grupo_id_sistema_id_pk" PRIMARY KEY("grupo_id","sistema_id")
);
--> statement-breakpoint
CREATE TABLE "avisos_sistemas" (
	"usuario_id" uuid NOT NULL,
	"sistema_id" uuid NOT NULL,
	"regla" jsonb,
	"mio" boolean DEFAULT false NOT NULL,
	CONSTRAINT "avisos_sistemas_usuario_id_sistema_id_pk" PRIMARY KEY("usuario_id","sistema_id")
);
--> statement-breakpoint
-- El teléfono pasa a ser su sesión, y la ficha puede faltar: el que no tiene mensajero pregunta él. Una sesión tenía ya una sola
-- ficha; si dos apuntes a la vez dejaron dos, queda la última.
DELETE FROM "aparatos" a USING "aparatos" b WHERE a."sesion" = b."sesion" AND (a."puesto", a."ficha") < (b."puesto", b."ficha");--> statement-breakpoint
DROP INDEX "aparatos_sesion_index";--> statement-breakpoint
ALTER TABLE "aparatos" DROP CONSTRAINT "aparatos_pkey";--> statement-breakpoint
ALTER TABLE "aparatos" ADD PRIMARY KEY ("sesion");--> statement-breakpoint
ALTER TABLE "aparatos" ALTER COLUMN "ficha" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "avisos_ajustes" ADD CONSTRAINT "avisos_ajustes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_grupos" ADD CONSTRAINT "avisos_grupos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_grupos" ADD CONSTRAINT "avisos_grupos_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_grupos_sistemas" ADD CONSTRAINT "avisos_grupos_sistemas_grupo_id_avisos_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."avisos_grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_grupos_sistemas" ADD CONSTRAINT "avisos_grupos_sistemas_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_sistemas" ADD CONSTRAINT "avisos_sistemas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_sistemas" ADD CONSTRAINT "avisos_sistemas_sistema_id_sistemas_id_fk" FOREIGN KEY ("sistema_id") REFERENCES "public"."sistemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "avisos_grupos_usuario_id_index" ON "avisos_grupos" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "avisos_grupos_sistemas_sistema_id_index" ON "avisos_grupos_sistemas" USING btree ("sistema_id");--> statement-breakpoint
CREATE INDEX "avisos_sistemas_sistema_id_index" ON "avisos_sistemas" USING btree ("sistema_id");--> statement-breakpoint
ALTER TABLE "aparatos" ADD CONSTRAINT "aparatos_ficha_unique" UNIQUE("ficha");--> statement-breakpoint
-- Lo que cada quien había callado pasa a su regla general, con el nivel de fábrica de su papel. La preferencia se queda donde
-- estaba, sin usarse.
INSERT INTO "avisos_ajustes" ("usuario_id", "general")
SELECT p."usuario_id", jsonb_build_object('nivel', CASE u."rol" WHEN 'cliente' THEN 'todo' WHEN 'tecnico' THEN 'importante' ELSE 'grave' END, 'cambios', x.cambios, 'noche', false)
FROM "preferencias" p
JOIN "usuarios" u ON u."id" = p."usuario_id"
CROSS JOIN LATERAL (
  SELECT jsonb_object_agg(c, 'no') AS cambios
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p."valor" -> 'canales') = 'array' THEN p."valor" -> 'canales' ELSE '[]'::jsonb END) c
  WHERE c IN ('fallas', 'apagones', 'visitas', 'cotizaciones', 'solicitudes')
) x
WHERE p."clave" = 'avisos.callados' AND x.cambios IS NOT NULL;--> statement-breakpoint
-- Ahora dan aviso también la conexión, la batería, el inversor que no toma la luz y lo que no es grave. Lo que es solo
-- informativo no (ni la inestabilidad de la red, que lo es); el apagón sí, aunque lo sea.
DROP TRIGGER alerta_nueva ON alertas;--> statement-breakpoint
CREATE TRIGGER alerta_nueva AFTER INSERT ON alertas FOR EACH ROW
  WHEN (NEW.gravedad <> 'info' OR NEW.asunto IN ('apagon', 'suelto_de_calle', 'bateria_baja', 'sin_conexion')) EXECUTE FUNCTION suceso_de_alerta();--> statement-breakpoint
DROP TRIGGER alerta_cambiada ON alertas;--> statement-breakpoint
CREATE TRIGGER alerta_cambiada AFTER UPDATE ON alertas FOR EACH ROW
  WHEN ((NEW.gravedad <> 'info' OR OLD.gravedad <> 'info' OR NEW.asunto IN ('apagon', 'suelto_de_calle', 'bateria_baja', 'sin_conexion') OR OLD.asunto IN ('apagon', 'suelto_de_calle', 'bateria_baja', 'sin_conexion'))
    AND (OLD.hasta IS DISTINCT FROM NEW.hasta OR OLD.gravedad IS DISTINCT FROM NEW.gravedad OR OLD.asunto IS DISTINCT FROM NEW.asunto))
  EXECUTE FUNCTION suceso_de_alerta();
