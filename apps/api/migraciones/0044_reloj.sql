CREATE TABLE "relojes_pedidos" (
	"secreto_huella" text PRIMARY KEY NOT NULL,
	"codigo_huella" text NOT NULL,
	"sal" text NOT NULL,
	"nombre" text NOT NULL,
	"vence" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"con_sesion" text,
	"reloj_id" uuid,
	"desde" timestamp with time zone,
	CONSTRAINT "relojes_pedidos_codigoHuella_unique" UNIQUE("codigo_huella")
);
--> statement-breakpoint
ALTER TABLE "sesiones" ADD COLUMN "reloj" uuid;--> statement-breakpoint
ALTER TABLE "sesiones" ADD COLUMN "reloj_nombre" text;--> statement-breakpoint
ALTER TABLE "sesiones" ADD COLUMN "reloj_desde" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sesiones" ADD COLUMN "reloj_visto" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "relojes_pedidos" ADD CONSTRAINT "relojes_pedidos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_reloj_unique" UNIQUE("reloj");