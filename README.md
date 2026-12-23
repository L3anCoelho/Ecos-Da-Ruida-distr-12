# Várzea · Vila Itaim

Jogo de sobrevivência zumbi na Vila Itaim (Zona Leste de São Paulo), sobre o
mapa real do bairro (`bairro.js`, dados do OpenStreetMap).

## Arquivos

| Arquivo                          | O que é                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `index.html`, `estilo.css`       | página e visual do jogo                                                                    |
| `jogo.js`                        | o jogo: mapa, construções, personagem, interiores, câmera, minimapa                        |
| `menu.js`                        | tela inicial: apelido, personagem, offline ou online, gráficos                             |
| `graficos.js`                    | níveis de qualidade gráfica e som (salvos no navegador)                                    |
| `personagens.js`, `personagens/` | lista de personagens e as folhas de sprites                                                |
| `mundo.js`                       | portas, cargas, ações da tela, hora do dia e o que é igual para todos                      |
| `veiculos.js`                    | física dos carros, carroças, engate e guincho                                              |
| `luz.js`                         | sol, sombras, postes, janelas, faróis e lanterna                                           |
| `som.js`                         | sons gerados pelo navegador                                                                |
| `sala.js`, `lib/`                | salas online direto entre navegadores (PeerJS)                                             |
| `zumbis.js`                      | zumbis: tipos, inteligência artificial, animações e golpe do jogador                       |
| `bairro.js`                      | o mapa da Vila Itaim (não alterar)                                                         |
| `salinas-leste.js`               | fachada da Rua Salinas desenhada a partir dos panoramas (referência; a página não carrega) |
| `online.js`, `online.css`        | modo online: outros sobreviventes, chat de texto e chat de voz                             |
| `server/`                        | servidor do modo online (WebSocket) e acesso ao banco no Supabase                          |
| `tools/`                         | testes automáticos                                                                         |

## Jogar

Pelo link: **https://l3ancoelho.github.io/Ecos-Da-Ruida-distr-12/** (atualiza sozinho
um ou dois minutos depois de cada push na `main`). Também dá para abrir o
`index.html` com dois cliques.

Na tela inicial, escolha apelido, personagem e o modo:

- **Offline**: sozinho. Esc pausa o jogo.
- **Online > Ser host**: abre o seu mapa. Precisa deixar o jogo aberto.
- **Online > Procurar**: lista quem está com sala aberta; clique para entrar no mapa.

| Tecla           | Ação                                                     |
| --------------- | -------------------------------------------------------- |
| W A S D / setas | Andar; no carro, acelerar, frear e virar                 |
| Shift           | Correr                                                   |
| Espaço          | Golpear (também arromba porta trancada); freio de mão    |
| E               | Entrar e sair de casas e carros                          |
| C / X           | Fechar ou abrir a porta / trancar ou destrancar          |
| L               | Luz da casa; farol do carro                              |
| G               | Engatar ou soltar carroça; guinchar carro                |
| Q / Z           | Pegar, largar e carregar volumes / comer ou beber        |
| H               | Buzina                                                   |
| F               | Lanterna                                                 |
| R               | Girar a câmera                                           |
| M               | Mapa do setor                                            |
| Roda do mouse   | Zoom                                                     |
| Esc             | Pausa e gráficos (baixe a Qualidade se estiver travando) |

### Casas, carros e cargas

- A soleira âmbar mostra a porta da casa. Quem tranca por fora fica com a chave; por dentro qualquer um destranca.
- Zumbis que estavam atrás de você batem na porta até arrombar. Com a luz da casa apagada eles desistem mais cedo.
- Cabem dois por carro: motorista e carona. Uns 18% dos carros não pegam, mas dá para guinchar.
- Para engatar, pare com a traseira perto da carroça ou do carro e aperte G. A carroça leva 8 volumes; o carro, 3.
- Um dia no jogo dura 20 minutos.

### Personagem novo

Ponha a folha de sprites em `personagens/` (8 linhas, uma por direção, com 6 quadros
de 56 × 80 cada, fundo transparente) e some um item na `LISTA` do `personagens.js`.

## Zumbis

| Tipo       | Vida | Velocidade (andando / perseguindo)           | Dano | Visão |
| ---------- | ---- | -------------------------------------------- | ---- | ----- |
| Comum      | 60   | 0,55 / 1,05 m/s                              | 8    | 11 m  |
| Corredor   | 40   | 0,8 / 4,2 m/s (mais rápido que você andando) | 6    | 14 m  |
| Resistente | 180  | 0,4 / 0,85 m/s                               | 15   | 9 m   |

- Ficam parados ou patrulham perto de onde estão.
- Veem você dentro de um cone de visão; as casas bloqueiam a vista; com a lanterna ligada, enxergam você de mais longe.
- Ouvem barulho: correr faz bastante, andar faz pouco, golpear faz muito. Quem ouve vai investigar o lugar (aparece um "?").
- Ao ver você, gritam (aparece um "!") e perseguem; de perto, preparam o golpe e atacam.
- Se perdem você de vista, vão até o último lugar onde te viram, procuram por alguns segundos e voltam para onde estavam.
- Cada golpe (Espaço) tira 15 de vida e empurra o zumbi; ao morrer, o corpo cai e fica no chão.

## Online: como funciona

Nas salas (**Ser host** / **Procurar**) os navegadores conversam direto, sem servidor
nosso e sem conta. O serviço público do PeerJS só apresenta um ao outro. O host calcula
zumbis, portas e cargas; quem dirige calcula o próprio carro. Algumas redes bloqueiam
conexão direta: nesse caso, troque quem é o host. Se uma mudança impedir que versões
diferentes joguem juntas, aumente `VERSAO` no `sala.js`.

## Servidor com contas (opcional)

Requer Node.js 22.5 ou mais novo.

```
npm install
npm start
```

Abra **http://localhost:3000**, clique em **ONLINE > Servidor com conta** e entre com
apelido e senha. O primeiro acesso com um apelido cria a conta.

- **Enter** ou **T**: chat de texto (Esc cancela).
- **Entrar na voz** (painel à direita) liga o microfone. Modos: segurar **V** para
  falar, microfone aberto ou mudo. Com _voz por proximidade_, quem está longe no
  mapa fica mais baixo (volume cheio até 6 m, some a partir de 35 m).
- Amigos em outros computadores: `http://IP-DO-SEU-PC:3000` (libere a porta 3000
  no firewall). A voz só funciona em `localhost` ou HTTPS. Para HTTPS, defina
  `TLS_KEY` e `TLS_CERT` antes do `npm start`, ou use um túnel HTTPS.
- Quem está conectado há mais tempo calcula zumbis, portas e cargas para todos; se sair, o próximo assume.

## Banco de dados (Supabase)

As contas, posições e mensagens ficam no projeto Supabase próprio do jogo,
**"varzea-vila-itaim"** (região São Paulo). As tabelas ficam no schema `jogo`, e o
SQL está em `server/supabase-schema.sql`.

- Senhas guardadas só como hash bcrypt.
- O schema não fica exposto pela API: o servidor acessa apenas pelas funções `public.jogo_*`.
- Configuração em `server/supabase.local.json` (fora do git):
  ```json
  { "url": "https://mvlxykucymdamdhuuina.supabase.co", "key": "sb_publishable_..." }
  ```
- As variáveis de ambiente `SUPABASE_URL` e `SUPABASE_KEY`, se definidas, têm
  prioridade sobre o arquivo.

## Organização do código

O código é formatado com o Prettier (configuração em `.prettierrc.json`) e cada
parte tem um comentário explicando o que faz. Para reformatar depois de editar:

```
npm run formatar
```

O `bairro.js` (o mapa) fica de fora da formatação (`.prettierignore`).

## Testes

```
npm run test:browser    # jogo, zumbis, casas, carros e online com dois jogadores (banco em memória)
                        # só uma parte: npm run test:browser -- base | mundo | sala
npm run test:server     # servidor (banco em memória)
npm run test:supabase   # teste ao vivo no Supabase (cria um jogador "teste_xxxxxx")
```
