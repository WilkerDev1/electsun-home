ALTER TABLE "sistemas" ADD COLUMN "golpe_por_ver" jsonb;--> statement-breakpoint
UPDATE "alertas" SET "titulo" = 'Inestabilidad en la red' WHERE "codigo" = 'red.golpe' AND "titulo" = 'Golpe en la calle';
