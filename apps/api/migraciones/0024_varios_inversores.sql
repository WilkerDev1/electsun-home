CREATE TABLE "link_inversores" (
	"link_id" text NOT NULL,
	"canal" integer DEFAULT 0 NOT NULL,
	"inversor_id" uuid NOT NULL,
	CONSTRAINT "link_inversores_link_id_canal_pk" PRIMARY KEY("link_id","canal")
);
--> statement-breakpoint
ALTER TABLE "equipos" ADD COLUMN "con_pinza" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "strings" ADD COLUMN "inversor_id" uuid;--> statement-breakpoint
ALTER TABLE "link_inversores" ADD CONSTRAINT "link_inversores_link_id_links_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("link_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_inversores" ADD CONSTRAINT "link_inversores_inversor_id_equipos_id_fk" FOREIGN KEY ("inversor_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "link_inversores_inversor_id_index" ON "link_inversores" USING btree ("inversor_id");--> statement-breakpoint
ALTER TABLE "strings" ADD CONSTRAINT "strings_inversor_id_equipos_id_fk" FOREIGN KEY ("inversor_id") REFERENCES "public"."equipos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Cada inversor, en su fila. Los que van detrás en la lista dejan sitio a los nuevos.
UPDATE "equipos" e SET "orden" = e."orden" + x.corre FROM (
  SELECT "id", coalesce(sum(CASE WHEN "tipo" = 'inversor' AND "retirado" IS NULL THEN "cantidad" - 1 ELSE 0 END) OVER (PARTITION BY "sistema_id" ORDER BY "orden", "id" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS corre FROM "equipos"
) x WHERE x."id" = e."id" AND x.corre > 0 AND e."orden" < 1000;--> statement-breakpoint
-- Lo anotado en el dibujo de «el tercero de esa línea» sigue siendo del tercero.
DO $$
DECLARE e record; raiz uuid; previo uuid; k integer; viejo text; nuevo text;
BEGIN
  FOR e IN SELECT * FROM "equipos" WHERE "tipo" = 'inversor' AND "retirado" IS NULL AND "cantidad" > 1 LOOP
    raiz := e."id"; previo := e."reemplaza_a";
    WHILE previo IS NOT NULL LOOP
      raiz := previo;
      SELECT "reemplaza_a" INTO previo FROM "equipos" WHERE "id" = raiz;
    END LOOP;
    -- Del último al primero: el 1 también es el principio del 12.
    FOR k IN REVERSE e."cantidad"..1 LOOP
      viejo := 'inversor:' || raiz || ':' || k;
      nuevo := 'inversor:' || CASE WHEN k = 1 THEN raiz::text ELSE (SELECT substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-8' || substr(h, 18, 3) || '-' || substr(h, 21) FROM (SELECT md5(e."id" || ':' || k) AS h) z) END;
      UPDATE "cambios_instalacion" SET "cambio" = replace("cambio"::text, viejo, nuevo)::jsonb WHERE "sistema_id" = e."sistema_id" AND strpos("cambio"::text, viejo) > 0;
      UPDATE "dibujos" SET "sitios" = replace("sitios"::text, viejo, nuevo)::jsonb WHERE "sistema_id" = e."sistema_id" AND strpos("sitios"::text, viejo) > 0;
      UPDATE "fotos" SET "pieza" = replace("pieza", viejo, nuevo) WHERE "sistema_id" = e."sistema_id" AND strpos("pieza", viejo) > 0;
    END LOOP;
  END LOOP;
END $$;--> statement-breakpoint
-- El identificador sale del de la primera, como en `gemelo` (consultas/equipos.ts): así se sabe cuáles son.
INSERT INTO "equipos" ("id", "sistema_id", "catalogo_id", "tipo", "marca", "modelo", "cantidad", "serie", "instalado", "garantias", "notas", "orden", "instalado_por")
  SELECT (substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-8' || substr(h, 18, 3) || '-' || substr(h, 21))::uuid,
    e."sistema_id", e."catalogo_id", e."tipo", e."marca", e."modelo", 1, NULL, e."instalado", e."garantias", e."notas", e."orden" + k - 1, e."instalado_por"
  FROM "equipos" e CROSS JOIN LATERAL generate_series(2, e."cantidad") AS k CROSS JOIN LATERAL (SELECT md5(e."id" || ':' || k) AS h) z
  WHERE e."tipo" = 'inversor' AND e."retirado" IS NULL AND e."cantidad" > 1;--> statement-breakpoint
UPDATE "equipos" SET "cantidad" = 1 WHERE "tipo" = 'inversor' AND "retirado" IS NULL AND "cantidad" > 1;--> statement-breakpoint
-- Con un solo inversor, los strings y el Link son suyos. Con varios, nadie lo ha dicho.
UPDATE "strings" s SET "inversor_id" = u."id" FROM (SELECT "sistema_id", (array_agg("id"))[1] AS "id" FROM "equipos" WHERE "tipo" = 'inversor' AND "retirado" IS NULL GROUP BY "sistema_id" HAVING count(*) = 1) u WHERE u."sistema_id" = s."sistema_id";--> statement-breakpoint
INSERT INTO "link_inversores" ("link_id", "inversor_id") SELECT l."link_id", u."id" FROM "links" l JOIN (SELECT "sistema_id", (array_agg("id"))[1] AS "id" FROM "equipos" WHERE "tipo" = 'inversor' AND "retirado" IS NULL GROUP BY "sistema_id" HAVING count(*) = 1) u ON u."sistema_id" = l."sistema_id";
