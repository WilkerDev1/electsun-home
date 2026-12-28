CREATE TABLE "funciones_cambios" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "funciones_cambios_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"funcion" text NOT NULL,
	"encendida" boolean NOT NULL,
	"cuando" timestamp with time zone NOT NULL,
	"quien" text NOT NULL,
	"usuario_id" uuid
);
