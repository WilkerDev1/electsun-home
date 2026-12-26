CREATE TABLE "avisos_leidos" (
	"usuario_id" uuid NOT NULL,
	"alerta_id" uuid NOT NULL,
	"veces" integer NOT NULL,
	"leido" timestamp with time zone NOT NULL,
	CONSTRAINT "avisos_leidos_usuario_id_alerta_id_pk" PRIMARY KEY("usuario_id","alerta_id")
);
--> statement-breakpoint
ALTER TABLE "alertas" ADD COLUMN "strings" jsonb;--> statement-breakpoint
ALTER TABLE "sistemas" ADD COLUMN "red" jsonb;--> statement-breakpoint
ALTER TABLE "avisos_leidos" ADD CONSTRAINT "avisos_leidos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_leidos" ADD CONSTRAINT "avisos_leidos_alerta_id_alertas_id_fk" FOREIGN KEY ("alerta_id") REFERENCES "public"."alertas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Los strings que un aviso ya nombraba en su texto pasan a su columna.
UPDATE "alertas" SET "strings" = to_jsonb(string_to_array(split_part(split_part("tecnico", ' · Sin corriente: ', 2), ' · ', 1), ', ')) WHERE "tecnico" LIKE '% · Sin corriente: %';
