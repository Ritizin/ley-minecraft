# Ley MC Bot (protótipo standalone)

Bot de Minecraft controlado por chat, pra testar antes de integrar no projeto Ley de verdade.
Usa [mineflayer](https://github.com/PrismarineJS/mineflayer).

## ⚠️ Sobre a versão "1.21.11"

O Minecraft Java não tem uma versão `1.21.11` — o versionamento vai até o número de patch
(ex: `1.21`, `1.21.1`, `1.21.4`...). Confirma no server (arquivo `server.properties` ou o log
de boot) qual versão exata o seu Paper/Vanilla/Fabric tá rodando. Se não souber, deixa
`MC_VERSION=auto` no `.env` que o mineflayer detecta sozinho na hora de conectar — é a opção
mais segura.

Detalhe importante: o **mineflayer só suporta bem versões que o Prismarine já mapeou**
(a lib de dados de blocos/itens/protocolo). Geralmente cobre até a versão estável mais recente
com uns dias/semanas de atraso. Se você tá num servidor `1.21.4`/`1.21.5` bem novinho e o bot
não conseguir logar, o motivo mais provável é esse (não a rede) — dá pra conferir rodando
`npx mcdata-versions` ou olhando o `node_modules/minecraft-data/minecraft-data/data/pc/common/versions.json`.

## Instalando no Termux

```bash
pkg update && pkg upgrade -y
pkg install nodejs-lts -y
# opcional mas recomendado, ajuda o npm a compilar dependências nativas
pkg install python git build-essential -y
```

Copia essa pasta `mc-bot/` pro celular (via `termux-setup-storage` + copiar de Downloads, ou
`git clone` se você subir isso num repositório privado), entra nela e instala:

```bash
cd mc-bot
npm install
cp .env.example .env
nano .env   # ajusta MC_HOST_LOCAL, MC_VERSION, MC_BOT_USERNAME, MC_OWNERS
```

Se o servidor do Minecraft **também** roda nesse mesmo Termux (o caso que você descreveu:
servidor no Termux do celular, você jogando pelo PC), o bot como está agora (rodando também
no Termux) deve conectar por `127.0.0.1`. Se no futuro você quiser rodar o bot no PC junto
com o cliente do Minecraft e falar com o servidor do celular, aí sim entra o Tailscale: instala
o Tailscale nos dois lados, pega o IP `100.x.x.x` do celular e coloca em `MC_HOST_TAILSCALE`
no `.env` — o `src/config.js` já tenta `127.0.0.1` primeiro e cai pro Tailscale automaticamente
se o localhost não responder.

## Rodando

```bash
npm start
```

Se conectar certo, o bot vai falar `[Ley] cheguei!` no chat do jogo. Manda os comandos
direto no chat (não precisa ser dono de nada, só configura seu nick em `MC_OWNERS` no `.env`
pra ninguém além de você poder comandar ele no servidor):

Manda `!ajuda` no chat pra ele listar tudo isso de novo em jogo.

**Movimento**
| Comando | O que faz |
|---|---|
| `!parar` | cancela qualquer coisa que ele esteja fazendo |
| `!seguir` | segue você |
| `!vem` | vai até você uma vez (não fica seguindo) |
| `!ir <x> <y> <z>` | vai pra uma coordenada específica |
| `!explorar <raio>` | anda por uma área explorando (raio opcional, padrão 40) |
| `!marcar-casa` | salva a posição atual como "casa" |
| `!ir-para-casa` | volta pra posição marcada com `!marcar-casa` |

**Recursos e mineração**
| Comando | O que faz |
|---|---|
| `!minerar` | minera todo minério que achar num raio de ~48 blocos |
| `!minerar-diamante` | minera só diamante (superficial + deepslate) |
| `!cavar <distância>` | cava um túnel 1x2 na direção que ele tá olhando |
| `!ponte <distância>` | constrói uma ponte à frente enquanto anda (atravessar vazio/lava) |

**Construção**
| Comando | O que faz |
|---|---|
| `!casa-grande` | constrói uma casa grande de 2 andares com telhado |
| `!casa-base` | constrói uma casa pequena com alçapão escondido levando a uma sala secreta 4 blocos abaixo |

**Comida**
| Comando | O que faz |
|---|---|
| `!plantar` | planta semente/muda que tiver no inventário em terra arada/grama por perto |
| `!colher` | colhe plantação madura por perto |
| `!cacar` | caça vaca/porco/galinha/ovelha/coelho perto pra conseguir carne |
| `!pescar <rodadas>` | pesca perto de água (padrão 5 rodadas) |

**Crafting**
| Comando | O que faz |
|---|---|
| `!craftar <item> <qtd>` | fabrica um item (usa/monta mesa de trabalho se precisar) |
| `!fundir <item> <qtd>` | funde item numa fornalha próxima (precisa de combustível) |

**Itens**
| Comando | O que faz |
|---|---|
| `!guardar` | deposita itens (menos ferramentas equipadas e comida) num baú próximo |
| `!pegar` | vai até itens dropados no chão por perto |
| `!equipar <item>` | equipa item na mão ou armadura |
| `!dropar <item> <qtd>` | joga item no chão |
| `!dar <item> <qtd>` | te dá um item (precisa estar perto dele) |

**Combate e proteção**
| Comando | O que faz |
|---|---|
| `!ataca` | ataca o mob mais próximo |
| `!guarda` / `!defender` | fica patrulhando e defendendo a área (casa marcada ou posição atual) |

**Outros**
| Comando | O que faz |
|---|---|
| `!dormir` | vai até uma cama e dorme |
| `!status` | mostra vida, fome, tarefa atual e inventário |
| `!ajuda` | lista todos os comandos |

## Sobrevivência (automático, sem precisar de comando)

- Come sozinho quando a fome baixa (plugin `auto-eat`)
- Ataca mobs hostis próximos se a vida tiver ok; foge se a vida estiver baixa (≤8 de 20)
- Coloca tocha quando o nível de luz tá baixo (evita spawn de mob enquanto ele minera/constrói)
- Se morrer, ele avisa no chat e fica parado até você mandar um comando novo (evita ele sair
  fazendo besteira sem itens logo depois de respawnar pelado)

## Limitações desse protótipo (de propósito, pra ficar simples de testar primeiro)

- As casas são construções bem geométricas (paredes retas + telhado em degraus), não tem
  decoração fina ainda — dá pra evoluir o blueprint depois que a gente validar que o fluxo
  de "checa material → busca o que falta → constrói" funciona na prática.
- Crafting automático cobre só o básico (planks a partir de logs, tocha a partir de
  carvão+stick). Porta, vidro, escada e alçapão ainda não são craftados sozinhos — se faltar,
  ele avisa no chat e pula aquela peça específica em vez de travar a construção inteira.
- `!minerar` não filtra por profundidade ainda (ele vai atrás de qualquer minério visível,
  inclusive superficial) — dá pra refinar depois.

## Próximo passo

Depois de testar esse protótipo isolado, a gente porta pra um módulo `src/modules/minecraft/`
dentro do `ley-backend`, do mesmo jeito que o `spotify` e o `google-home` já estão organizados,
com uma aba "Jogos" no frontend mostrando status do bot, log do chat do Minecraft e os botões
de comando.
