CREATE TABLE "accesos" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"huella" text NOT NULL,
	"vence" timestamp with time zone NOT NULL,
	CONSTRAINT "accesos_huella_unique" UNIQUE("huella")
);
--> statement-breakpoint
ALTER TABLE "saludes" ALTER COLUMN "puntaje" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "links" ADD COLUMN "vinculado" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accesos" ADD CONSTRAINT "accesos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;