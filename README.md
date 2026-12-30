# Eco das Ruínas: Distrito 12

Jogo de sobrevivência zumbi na Vila Itaim (Zona Leste de São Paulo), sobre o
mapa real do bairro (`bairro.js`, dados do OpenStreetMap).

## Arquivos

| Arquivo                    | O que é                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `index.html`, `estilo.css` | página e visual do jogo                                                                                      |
| `jogo.js`                  | o jogo: colisão, sobrevivente, câmera, controles, mapa e o que aparece em cada quadro                        |
| `cena.js`                  | câmera (usada pelos dois visuais) e o visual anterior (WebGL 2)                                              |
| `cenario3d.js`             | visual novo, no mapa inteiro (Three.js): chão, água, luz, sombras e o que se mexe                            |
| `cenario3d-modelos.js`     | casas, comércios, ruínas, paróquia, 15 veículos, árvores, postes, pontes e trilhos do visual novo            |
| `cenario3d-texturas.js`    | texturas em pixel art do visual novo, pintadas quando o jogo abre                                            |
| `cidade.js`                | casas, ruas, rios, interiores e o que fica espalhado, a partir do `bairro.js`                                |
| `arte.js`                  | modelos 3D: pessoas, infectados, 15 veículos, itens, cargas e portas                                         |
| `mochila.js`               | mochila: itens, armas, montagem e doação                                                                     |
| `toque.js`, `toque.css`    | controles do celular (desenhos em `interface/toque/`)                                                        |
| `menu.js`                  | tela inicial: apelido, personagem, offline ou online, gráficos                                               |
| `graficos.js`              | níveis de qualidade gráfica e som (salvos no navegador)                                                      |
| `personagens.js`           | lista de personagens jogáveis e a pose dos bonecos                                                           |
| `sprites/`, `interface/`   | ícones, retratos, botões e logo; em `sprites/originais/` estão as folhas completas, que a página não carrega |
| `mundo.js`                 | portas, cargas, ações da tela, hora do dia e o que é igual para todos                                        |
| `veiculos.js`              | física dos carros, carroças, engate e guincho                                                                |
| `cabine.js`                | carros por dentro: volante, painel, câmbio, rádio e bancos dos 15 veículos, e a câmera do banco              |
| `luz.js`                   | hora do dia, sol, postes, janelas, faróis e lanterna                                                         |
| `som.js`                   | sons gerados pelo navegador                                                                                  |
| `terceira.js`              | câmera em terceira pessoa: atrás do ombro ou do carro, sem atravessar parede                                 |
| `olhos.js`                 | primeira pessoa a pé: câmera, mira, mouse preso na tela e as mãos                                            |
| `xavier360.js`             | Xavier em 3D que vira sprite na hora; teste no jogo e em `teste-xavier.html`                                 |
| `xavier-sprites.js`        | Xavier em sprites por parte do corpo, no jogo e em `teste-xavier.html`                                       |
| `sala.js`                  | salas online direto entre navegadores (PeerJS)                                                               |
| `lib/`                     | bibliotecas: PeerJS e Three.js                                                                               |
| `zumbis.js`                | zumbis: tipos, inteligência artificial, animações e golpe do jogador                                         |
| `bairro.js`                | o mapa da Vila Itaim (não alterar)                                                                           |
| `salinas-leste.js`         | fachada da Rua Salinas desenhada a partir dos panoramas (referência; a página não carrega)                   |
| `online.js`, `online.css`  | modo online: outros sobreviventes, chat de texto e chat de voz                                               |
| `server/`                  | servidor do modo online (WebSocket) e acesso ao banco no Supabase                                            |
| `tools/`                   | testes automáticos e o `sprites.py`, que gera os ícones                                                      |

## Jogar

Pelo link: **https://l3ancoelho.github.io/Ecos-Da-Ruida-distr-12/** (atualiza sozinho
um ou dois minutos depois de cada push na `main`). Também dá para abrir o
`index.html` com dois cliques.

Na tela inicial, escolha apelido, personagem e o modo:

- **Offline**: sozinho. Esc pausa o jogo.
- **Online > Ser host**: abre o seu mapa. Precisa deixar o jogo aberto.
- **Online > Procurar**: lista quem está com sala aberta; clique para entrar no mapa.

| Tecla            | Ação                                                                      |
| ---------------- | ------------------------------------------------------------------------- |
| W A S D / setas  | Andar; no carro, acelerar, frear e virar                                  |
| Shift            | Correr                                                                    |
| Espaço ou clique | Atacar (também arromba porta trancada); no carro, Espaço é o freio de mão |
| 1 / 2 / 3        | Bastão / pistola / mãos livres                                            |
| R                | Recarregar a pistola                                                      |
| B                | Mochila                                                                   |
| E                | Entrar e sair de casas e carros                                           |
| C / X            | Fechar ou abrir a porta / trancar ou destrancar                           |
| P                | Primeira pessoa ou câmera de fora (no carro, o mesmo que C)               |
| C no carro       | Ver de dentro ou de fora do carro (arraste para olhar em volta)           |
| L                | Luz da casa; farol do carro                                               |
| G                | Engatar ou soltar carroça; guinchar carro                                 |
| Q / Z            | Pegar itens, pegar e largar volumes / comer ou beber o volume             |
| H                | Buzina                                                                    |
| F                | Lanterna                                                                  |
| Arrastar o mouse | Girar e inclinar a câmera (também `,` e `.`)                              |
| M                | Mapa do setor                                                             |
| Roda do mouse    | Zoom                                                                      |
| Esc              | Pausa e gráficos (baixe a Qualidade se estiver travando)                  |

### Primeira pessoa

- Aperte P. No computador, clique na cena: o mouse passa a virar a cabeça e o clique ataca onde está a mira.
  Esc solta o mouse e pausa. Se o navegador não deixar prender o mouse, arraste para olhar.
- Dentro de casa aparecem as paredes inteiras, janelas e teto (`interior(..., true)`, em `cidade.js`).

### Um jogador contra o outro

No online o fogo é livre: golpes e tiros ferem os outros jogadores (30% menos do que um infectado). Dentro
do carro só o tiro acerta, e a lataria segura parte. O tiro automático nunca escolhe gente, só infectados.
Quem cai volta para a Rua Abacatuaja com a mochila e fica protegido de jogadores por 5 segundos.

### No celular

Abra o mesmo link no celular: os controles aparecem sozinhos, deitado ou em pé. Para ver no
computador, abra com `?toque=1` no fim do endereço.

- **A pé**: direcional na esquerda (empurrar pouco anda devagar); na direita, atacar (segure para repetir), correr, trocar de arma, recarregar e lanterna.
- **No carro**: volante na esquerda; na direita, acelerador, freio (parado, dá ré) e P, o freio de mão. Farol, buzina, guincho e descer aparecem no meio.
- O olho liga e desliga a primeira pessoa.
- Arraste na cena para girar a câmera e use dois dedos para o zoom.
- No online, o balão abre o chat e o microfone fala enquanto estiver apertado (entre na voz pelo botão Online).

### Casas, carros e cargas

- A porta de madeira com soleira âmbar é a entrada da casa. Quem tranca por fora fica com a chave; por dentro qualquer um destranca.
- Zumbis que estavam atrás de você batem na porta até arrombar. Com a luz da casa apagada eles desistem mais cedo.
- Cabem dois por carro: motorista e carona. Um terço dos carros está batido e não pega: dá para guinchar ou usar um kit de reparo.
- Para engatar, pare com a traseira perto da carroça ou do carro e aperte G. A carroça leva 8 volumes; o carro, 3; caminhonete e furgão, 6; caminhão, 10; ônibus, 12.
- Um dia no jogo dura 20 minutos.

### Mochila, armas e montagem

- São 12 espaços. Vestir outra mochila dá mais 6.
- Os itens ficam pelas ruas e dentro das casas, e alguns infectados deixam cair.
- **Doar**: com um amigo a menos de 6 m, abra a mochila, clique no item e em Doar.
- O bastão é silencioso. A pistola acerta de longe, mas o tiro é ouvido a 32 m.

| Montar          | Precisa de                 |
| --------------- | -------------------------- |
| Curativo        | 2 panos                    |
| Kit médico      | 2 curativos, álcool e fita |
| Munição ×6      | pólvora e sucata           |
| Bastão          | 2 tábuas                   |
| Taco com pregos | bastão, 2 sucatas e fita   |
| Kit de reparo   | 3 sucatas, fita e pano     |
| Mochila         | 4 panos e 2 fitas          |

### Personagem, veículo ou item novo

- Personagem: some uma linha em `actors` (`arte.js`) e na `LISTA` do `personagens.js`.
- Veículo: some uma linha em `vehicles` (`arte.js`) e uma em `ACABAMENTO` (`cabine.js`, o interior). O
  mapa e a física usam as medidas dele; o visual novo escolhe a forma pelo tipo (`FORMA`, no
  `cenario3d-modelos.js`).
- Item: some em `objects` (`arte.js`) e em `ITENS` (`mochila.js`); a receita vai em `RECEITAS`.
- Depois rode `python tools/sprites.py` para refazer os ícones (precisa de Node.js e Pillow).

## Sentido da câmera

Em **Gráficos, som e câmera** cada um escolhe, no próprio aparelho, se arrastar a câmera (mouse ou dedo)
é normal ou invertido, separado para os lados e para cima e baixo. Vale também dentro do carro.

## Visual do cenário

O visual novo (3D pixelado) vale para o mapa inteiro e já vem ligado. Em **Gráficos, som e câmera >
Visual** dá para voltar ao anterior, que é mais leve. Sem placa de vídeo o jogo usa o anterior
sozinho.

- O mapa é montado em pedaços de 48 m, perto da câmera e aos poucos. Cada pedaço tem uma versão
  completa (perto) e uma leve (longe).
- As casas saem da planta de cada construção (`bairro.js`) e da mesma porta que o jogo usa. O
  que é parede no jogo é parede no desenho; nada aqui muda colisão, zumbis ou carros.
- A cor, o telhado, o quintal e o comércio de cada casa são sorteados pelo número dela: ficam
  sempre iguais para todos.
- Pessoas, infectados, itens e cargas são os modelos do `arte.js`.
- De dentro do carro, a rua sai do `cenario3d.js` e o interior (`cabine.js`) é desenhado pela `cena.js` na
  tela da frente, que fica transparente nos vidros.
- O que cada nível de qualidade liga está na tabela `NIVEL`, no começo do `cenario3d.js`.
- Para testar em computador sem placa de vídeo: `index.html?forcar3d=1` (fica lento).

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
- Mãos livres tiram 12 de vida, bastão 22, taco com pregos 40 e pistola 50. Ao morrer, o corpo cai e fica no chão.

## Online: como funciona

Nas salas (**Ser host** / **Procurar**) os navegadores conversam direto, sem servidor
nosso e sem conta. O serviço público do PeerJS só apresenta um ao outro. O host calcula
zumbis, portas, cargas e itens do chão; quem dirige calcula o próprio carro. Algumas redes bloqueiam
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
                        # só uma parte: npm run test:browser -- base | mundo | mochila | visual | sala
                        # | celular | cabine | olhos
npm run test:server     # servidor (banco em memória)
npm run test:supabase   # teste ao vivo no Supabase (cria um jogador "teste_xxxxxx")
```
