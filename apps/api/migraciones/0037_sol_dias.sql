CREATE TABLE "sol_dias" (
	"dia" date NOT NULL,
	"latitud" double precision NOT NULL,
	"longitud" double precision NOT NULL,
	"kwh" double precision NOT NULL,
	CONSTRAINT "sol_dias_dia_latitud_longitud_pk" PRIMARY KEY("dia","latitud","longitud")
);
