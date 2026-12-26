CREATE TABLE "campo_visita" (
	"visita_id" uuid NOT NULL,
	"clave" text NOT NULL,
	"valor" jsonb,
	"cuando" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"ocupa" integer NOT NULL,
	CONSTRAINT "campo_visita_visita_id_clave_pk" PRIMARY KEY("visita_id","clave")
);
--> statement-breakpoint
ALTER TABLE "campo_visita" ADD CONSTRAINT "campo_visita_visita_id_visitas_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visitas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campo_visita" ADD CONSTRAINT "campo_visita_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Las visitas sin enviar admiten desde ya «no revisado». Sus respuestas, y las visitas enviadas y cerradas, no se tocan.
UPDATE "visitas" SET "plantilla" = "plantilla" || jsonb_build_object('version', 2, 'pasos', (
	SELECT jsonb_agg("p"."v" || jsonb_build_object('campos', (
		SELECT coalesce(jsonb_agg(CASE WHEN "c"."v" ->> 'id' IN ('antes_paneles', 'antes_tablero', 'foto_pantalla', 'sin_fallas', 'hora_correcta', 'suciedad', 'sombras', 'sin_danos', 'estructura_firme', 'techo_sellado', 'cables_ok', 'breakers_ok', 'sobretension_ok', 'tierra_ok', 'sin_puntos_calientes', 'terminales_ok', 'rotulado_ok', 'ventilacion_libre', 'sin_ruido_olor', 'monitoreo_en_linea', 'antiisla_ok', 'foto_bateria', 'bms_comunica', 'bornes_ok', 'sin_deformacion', 'ambiente_ok', 'respaldo_ok', 'reapriete_hecho', 'despues_paneles') THEN "c"."v" || '{"noRevisado": true}'::jsonb ELSE "c"."v" END ORDER BY "c"."n"), '[]'::jsonb)
		FROM jsonb_array_elements("p"."v" -> 'campos') WITH ORDINALITY AS "c"("v", "n")
	)) ORDER BY "p"."n") FROM jsonb_array_elements("plantilla" -> 'pasos') WITH ORDINALITY AS "p"("v", "n")
))
WHERE "estado" IN ('programada', 'en_curso') AND "plantilla" ->> 'id' = 'preventivo-residencial' AND "plantilla" ->> 'version' = '1' AND jsonb_array_length("plantilla" -> 'pasos') > 0;
