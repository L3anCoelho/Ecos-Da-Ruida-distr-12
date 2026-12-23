"""Gera os ícones do jogo (pasta sprites/) a partir dos modelos do arte.js.

itens.png     um ícone por item da mochila, na ordem de art.objects
pessoas.png   uma linha por personagem jogável, 24 ângulos (a cada 15 graus)
veiculos.png  um ícone por veículo, na ordem de art.vehicles

Também tira da pasta interface/ a moldura dos botões e os ícones (interface/moldura.png
e interface/icones.png, na ordem de ICONES).

A projeção é a mesma dos atlas completos, que estão em sprites/originais/.
Uso: python tools/sprites.py   (precisa de Node.js e Pillow)
"""
from pathlib import Path
import json
import math
import subprocess

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
CELULA, INCLINA = 144, 0.82
# mesmos números da LISTA do personagens.js
PESSOAS = [0, 1, 11, 3, 10, 9, 2, 5]

CODIGO = """
const fs=require('fs'),vm=require('vm');
const c=vm.createContext({module:{}});
vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);
const a=c.module.exports;
console.log(JSON.stringify({
  itens:Object.values(a.objects).map(o=>o.mesh),
  pessoas:PESSOAS.map(i=>a.actor(i)),
  veiculos:a.vehicles.map((v,i)=>a.vehicle(i)),
}));
""".replace("PESSOAS", json.dumps(PESSOAS))


def quadro(modelo, angulo, zoom, base):
    c, s = math.cos(angulo), math.sin(angulo)
    p, q = math.sin(INCLINA), math.cos(INCLINA)
    im = Image.new("RGBA", (CELULA, CELULA))
    d = ImageDraw.Draw(im)
    faces = []
    for face in modelo:
        pts = []
        for x, y, z in face[0]:
            lado, fundo = x * c + y * s, x * s - y * c
            pts.append((CELULA / 2 + lado * zoom, base - (fundo * p + z * q) * zoom, fundo * q - z * p))
        cor = tuple(max(0, min(255, round(v * 270))) for v in face[1])
        faces.append((sum(i[2] for i in pts) / len(pts), [(round(x), round(y)) for x, y, _ in pts], cor))
    for _, pts, cor in sorted(faces, key=lambda f: -f[0]):
        d.polygon(pts, fill=cor)
    return im


def centro(modelo):
    v = [p for face in modelo for p in face[0]]
    meio = [(min(p[i] for p in v) + max(p[i] for p in v)) / 2 for i in range(3)]
    return [[[[p[i] - meio[i] for i in range(3)] for p in f[0]], *f[1:]] for f in modelo]


# Ícones que vieram prontos: arquivo e pedaço onde está o desenho (None = inteiro).
PRONTOS = {
    "carro": ("online/descer", (18, 30, 68, 96)),
    "farol": ("online/farol", (18, 30, 68, 96)),
    "buzina": ("online/buzina", (18, 30, 68, 96)),
    "voz": ("online/voz", (18, 30, 68, 96)),
    "online": ("online/online", (18, 30, 68, 96)),
    "porta": ("enter", None),
    "mapa": ("map", None),
    "fechar": ("close", None),
    "pausa": ("pause", None),
    "direita": ("right", None),
}
# E os que faltavam, no mesmo traço.
DESENHADOS = {
    "luz": ["..###..", ".#####.", ".#####.", ".#####.", "..###..", ".......", "..###..", "...#..."],
    "cadeado": ["..###..", ".#...#.", ".#...#.", "#######", "###.###", "###.###", "#######"],
    "gancho": ["...#...", "...#...", "..###..", "...#...", "...#..#", "#..#..#", "##.#.##", ".#####."],
    "comida": [".#####.", "#######", ".#####.", ".#...#.", ".#...#.", ".#####.", "#######", ".#####."],
    "mao": ["...#...", "...#...", "...#...", ".#####.", "..###..", "...#...", "#.....#", "#######"],
    "mochila": ["..###..", ".#...#.", ".#####.", "#######", "#.###.#", "#######", "##...##", "#######"],
    "arma": ["........", "########", "########", "..#.####", ".....###", ".....##.", "....###.", "....##.."],
    # controles do celular
    "correr": ["....##..", "....##..", ".#####..", "#..##.#.", "..###...", "..#.##..", ".##..#..", "#....##."],
    "recarregar": ["..####.#", ".#....##", "#....###", "#.......", "#.......", "#......#", ".#....#.", "..####.."],
    "lanterna": ["...#.#.#", "........", "..####.#", "..####..", "...##..#", "...##...", "...##...", "...##..."],
    "trocar": ["..#.....", ".######.", "..#...#.", "........", "........", ".#...#..", ".######.", ".....#.."],
    "volante": ["..####..", ".#....#.", "#......#", "########", "#..##..#", "#..##..#", ".#.##.#.", "..####.."],
    "descer": ["####....", "#..#..#.", "#..#...#", "#.######", "#..#...#", "#..#..#.", "#..#....", "####...."],
    "chat": [".######.", "########", "#.#.#.##", "########", ".######.", "..##....", ".##.....", ".#......"],
    "telacheia": ["###..###", "#......#", "#......#", "........", "........", "#......#", "#......#", "###..###"],
    "amigos": [".##..##.", ".##..##.", "........", "###..###", "###..###", "###..###", ".#....#.", ".#....#."],
    "olho": ["........", "..####..", ".#....#.", "#..##..#", "#..##..#", ".#....#.", "..####..", "........"],
}
ICONES = [*PRONTOS, *DESENHADOS]


def interface(pasta):
    lado = 44
    folha = Image.new("RGBA", (lado * len(ICONES), lado))
    for n, nome in enumerate(ICONES):
        if nome in PRONTOS:
            arquivo, corte = PRONTOS[nome]
            im = Image.open(pasta / f"{arquivo}.png").convert("RGBA")
            if corte:
                # só o que é dourado ou verde-claro; o fundo escuro do botão some
                im = im.crop(corte)
                im.putdata([p if p[0] > 150 or p[1] > 150 else (0, 0, 0, 0) for p in im.getdata()])
            im = im.crop(im.getbbox())
        else:
            linhas = DESENHADOS[nome]
            im = Image.new("RGBA", (len(linhas[0]) * 5, len(linhas) * 5))
            for y, linha in enumerate(linhas):
                for x, c in enumerate(linha):
                    if c == "#":
                        im.paste("#f0cc86", (x * 5, y * 5, x * 5 + 5, y * 5 + 5))
        im = im.crop((0, 0, min(lado, im.width), min(lado, im.height)))
        folha.paste(im, (n * lado + (lado - im.width) // 2, (lado - im.height) // 2))
    folha.save(pasta / "icones.png")
    # moldura: as pontas do botão pronto com um miolo liso
    b = Image.open(pasta / "online/descer.png").convert("RGBA")
    m = Image.new("RGBA", (48, b.height))
    m.paste(b.crop((0, 0, 21, b.height)), (0, 0))
    m.paste(b.crop((b.width - 27, 0, b.width, b.height)), (21, 0))
    m.save(pasta / "moldura.png")


OURO, OURO_CLARO, SOMBRA = "#a79164", "#f0cc86", "#1a211c"
ESCURO, MEIO, CLARO = "#2c352c", "#36413a", "#4b574b"


def disco(d, c, r, cor):
    """Círculo de pixels cheios, sem suavizar a borda."""
    for y in range(int(c - r), int(c + r) + 1):
        for x in range(int(c - r), int(c + r) + 1):
            if (x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2 <= r * r:
                d.point((x, y), cor)


def toque(pasta):
    """Controles do celular: botões, direcional, volante e pedais (toque.css)."""

    def folha(largura, altura=None):
        im = Image.new("RGBA", (largura, altura or largura))
        return im, ImageDraw.Draw(im)

    # botão redondo: solto e apertado (aceso)
    for nome, aro, miolo, brilho in (
        ("botao", OURO, ESCURO, CLARO),
        ("botao-aceso", OURO_CLARO, "#5b5436", "#7d7348"),
    ):
        im, d = folha(28)
        disco(d, 14, 14, SOMBRA)
        disco(d, 14, 13, aro)
        disco(d, 14, 11, SOMBRA)
        disco(d, 14, 10, miolo)
        d.line((10, 5, 17, 5), brilho)
        d.line((8, 6, 9, 6), brilho)
        im.save(pasta / f"{nome}.png")
    # botão de atacar: vermelho queimado
    for nome, aro, miolo, brilho in (
        ("atacar", OURO_CLARO, "#6d3427", "#99523c"),
        ("atacar-aceso", "#fff0c4", "#99482f", "#c97a55"),
    ):
        im, d = folha(36)
        disco(d, 18, 18, SOMBRA)
        disco(d, 18, 17, aro)
        disco(d, 18, 15, SOMBRA)
        disco(d, 18, 14, miolo)
        d.line((13, 6, 22, 6), brilho)
        d.line((10, 7, 12, 7), brilho)
        im.save(pasta / f"{nome}.png")
    # direcional: base com setas e o pino que segue o dedo
    im, d = folha(56)
    disco(d, 28, 28, SOMBRA)
    disco(d, 28, 27, OURO)
    disco(d, 28, 25, SOMBRA)
    disco(d, 28, 24, ESCURO)
    disco(d, 28, 15, MEIO)
    for n in range(4):
        for i in range(4):
            d.line((27 - i, 6 + i, 28 + i, 6 + i), OURO_CLARO)
        im = im.rotate(90)
        d = ImageDraw.Draw(im)
    im.save(pasta / "direcional.png")
    im, d = folha(24)
    disco(d, 12, 12, SOMBRA)
    disco(d, 12, 11, OURO_CLARO)
    disco(d, 12, 9, OURO)
    disco(d, 12, 5, "#8a7750")
    d.line((9, 3, 14, 3), "#fff0c4")
    im.save(pasta / "pino.png")
    # volante: aro, três raios e a buzina no meio
    im, d = folha(60)
    disco(d, 30, 30, SOMBRA)
    disco(d, 30, 29, OURO)
    disco(d, 30, 27, ESCURO)
    disco(d, 30, 23, OURO)
    disco(d, 30, 22, SOMBRA)
    disco(d, 30, 21, (0, 0, 0, 0))
    d.rectangle((8, 26, 51, 33), SOMBRA)
    d.rectangle((8, 27, 51, 32), ESCURO)
    d.rectangle((26, 34, 33, 52), SOMBRA)
    d.rectangle((27, 33, 32, 52), ESCURO)
    disco(d, 30, 10, SOMBRA)
    disco(d, 30, 9, OURO)
    disco(d, 30, 7, MEIO)
    d.rectangle((28, 2, 31, 6), OURO_CLARO)  # marca do centro, para ver o quanto virou
    im.save(pasta / "volante.png")
    # pedais: acelerador comprido, freio largo
    for nome, w, h, aceso in (
        ("acelerador", 24, 42, False),
        ("acelerador-aceso", 24, 42, True),
        ("freio", 30, 28, False),
        ("freio-aceso", 30, 28, True),
    ):
        im, d = folha(w, h)
        aro, fundo = (OURO_CLARO, "#5b5436") if aceso else (OURO, ESCURO)
        d.rectangle((1, 0, w - 2, h - 1), SOMBRA)
        d.rectangle((0, 1, w - 1, h - 2), SOMBRA)
        d.rectangle((2, 1, w - 3, h - 2), aro)
        d.rectangle((1, 2, w - 2, h - 3), aro)
        d.rectangle((3, 3, w - 4, h - 4), fundo)
        for y in range(6, h - 6, 4):
            d.rectangle((6, y, w - 7, y + 1), OURO_CLARO if aceso else CLARO)
        im.save(pasta / f"{nome}.png")


def main():
    interface(RAIZ / "interface")
    (RAIZ / "interface/toque").mkdir(exist_ok=True)
    toque(RAIZ / "interface/toque")
    saida = RAIZ / "sprites"
    saida.mkdir(exist_ok=True)
    m = json.loads(subprocess.check_output(["node", "-e", CODIGO, str(RAIZ / "arte.js")], encoding="utf8"))

    folha = Image.new("RGBA", (CELULA * len(m["itens"]), CELULA))
    for i, modelo in enumerate(m["itens"]):
        im = quadro(centro(modelo), math.radians(50), 230, CELULA / 2)
        folha.paste(im, (i * CELULA, 0))
    folha.save(saida / "itens.png")

    folha = Image.new("RGBA", (CELULA * 24, CELULA * len(m["pessoas"])))
    for i, modelo in enumerate(m["pessoas"]):
        for a in range(24):
            folha.paste(quadro(modelo, math.tau * a / 24, 82, 132), (a * CELULA, i * CELULA))
    folha.save(saida / "pessoas.png")

    folha = Image.new("RGBA", (CELULA * len(m["veiculos"]), CELULA))
    for i, modelo in enumerate(m["veiculos"]):
        tamanho = max(abs(p[1]) for f in modelo for p in f[0])
        folha.paste(quadro(centro(modelo), math.radians(60), 62 / tamanho, CELULA / 2), (i * CELULA, 0))
    folha.save(saida / "veiculos.png")


if __name__ == "__main__":
    main()
