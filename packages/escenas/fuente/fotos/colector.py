"""Registro de piezas: nombre -> función que la construye en la escena y devuelve sus datos."""
import importlib

MODULOS = ("p_inversores", "p_baterias", "p_paneles", "p_link", "p_electricos", "p_exterior", "p_marcas", "p_xts", "p_weco16k")


def _tabla():
    t = {}
    for m in MODULOS:
        try:
            t.update(importlib.import_module(m).PIEZAS)
        except ModuleNotFoundError as e:
            if e.name != m:
                raise
    return t


def todas():
    return list(_tabla())


def construye(n):
    d = _tabla()[n]()
    d.setdefault("apoyo", "suelo")
    d.setdefault("anclas", {})
    return d
