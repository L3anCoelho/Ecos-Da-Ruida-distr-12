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


def main():
    interface(RAIZ / "interface")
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
