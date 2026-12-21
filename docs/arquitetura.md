# Arquitetura e privacidade

## Fotos no lobby na 0.12.0

A conexão de grupos do Início negocia o protocolo 6 (recuando para o 5 com servidores antigos) apenas para trazer fotos em "Online agora": o app envia sua foto uma vez por conexão (`set-group-profile`), a listagem leva só `avatarId` e cada imagem é buscada sob demanda (`get-group-avatar`) e conferida pelo hash, como nas salas. As salas continuam no protocolo 5. Detalhes em [salas.md](salas.md).

## Protocolo 5 na 0.11.0

Fotos de perfil deixam de viajar dentro de cada `room-state`: o snapshot leva só `avatarId` e a imagem é buscada uma vez (`get-avatar`) e guardada como `blob:` no renderer. Grupos usam uma conexão de "lobby" separada, aberta apenas enquanto o Início está na tela; o servidor indexa salas por `groupKey` em memória e nunca recebe o segredo do convite. Quedas curtas da sinalização não fecham conexões WebRTC saudáveis em salas multi-tela: só os links quebrados são renegociados após a retomada. O lobby abre o WebSocket direto, e é ele que acorda servidores gratuitos suspensos: a primeira tentativa espera até 20 s, e as falhas são repetidas a cada 2 s por até 90 s (no máximo 30 conexões por minuto). Uma queda depois de conectado reabre essa janela, pois o servidor gratuito pode ter adormecido. Passada a janela sem sucesso, as tentativas espaçam para 2, 5, 10 e 30 s. A conexão de sala ainda consulta `/health` por até 60 s antes de abrir o WebSocket. Detalhes e matriz de compatibilidade em [salas.md](salas.md).

## Consolidação na 0.8.0

O protocolo de salas permanece 3. A interface preserva foco, seleção de texto e menus abertos usando identificadores estáveis de ação/participante/publicação; a remoção do controle leva o foco a um ponto visível da sala. Diálogos limitam Tab aos controles visíveis e habilitados, incluindo selects. Um anunciador persistente informa mudanças de estado sem repetir a mesma mensagem a cada renderização.

O diagnóstico exportado usa `schemaVersion: 2`: preferências e métricas permitidas, estado resumido da sessão e runtime fornecido pelo processo principal. Versões do Electron/Chromium/Node, arquitetura, estado do updater e memória do renderer podem aparecer; nomes, convites, tokens, endpoint, SDP, ICE e conteúdo da tela continuam fora do relatório. O renderer não escolhe os valores de runtime. `ageMs` identifica a idade da amostra exportada; medições antigas são descartadas.

O teto opcional `videoBitrateMbps` é validado de 1 a 30 e aplica um limite por espectador ao controlador de envio. Sua ausência preserva o bitrate padrão do perfil. O orçamento total e a adaptação continuam limitando o alvo; não há configuração de bitrate mínimo ou preenchimento artificial para forçar tráfego.

## Publicação e seleção na versão 0.7.0

O protocolo 3 usa `publish-state` para a captura própria e `watch-publication` para a única tela escolhida. `stream-signal` identifica a publicação e o peer. O servidor só encaminha SDP/ICE entre o dono da publicação e seu assinante atual, na mesma sala. Respostas da seleção têm `watchRequestId`; o aplicativo aguarda essa confirmação antes de aceitar ofertas para a nova recepção. Ao repetir uma seleção para tentar novamente, o publicador substitui sua conexão anterior.

Os snapshots incluem publicações, limite, seleção atual e assinantes da própria publicação. Cada cliente recebe apenas seu token de retomada. O renderer mantém controladores WebRTC separados para envio e recepção: dois publicadores podem assistir um ao outro sem confundir os peers. Os cartões de `stage.ts` não criam recepções; trocar de destaque descarta a anterior.

`preview.ts` pausa e desconecta apenas o player local quando o processo principal informa perda de foco, minimização ou ocultação. Esse evento nativo continua disponível mesmo com os temporizadores da captura ativos em segundo plano. A ponte fornece somente um booleano, sem expor janela ou APIs genéricas do sistema. A captura não é clonada, interrompida ou reconfigurada para essa economia.

A sinalização permanece sem mídia e sem SFU. Papéis administrativos não determinam quem pode capturar no protocolo 3: cada pessoa publica sua tela dentro do limite, com autorização local explícita. Detalhes de migração em [salas.md](salas.md). A seção seguinte descreve o protocolo anterior.

## Salas na versão 0.5.0

O protocolo 2 confirma compatibilidade por `hello` e mantém dono e moderadores separados do transmissor autorizado. O servidor envia snapshots `room-state` com os participantes, o dono, o transmissor e o estado da publicação; cada conexão recebe somente seu próprio token. `set-publisher` e `set-moderator` são operações restritas e validadas no backend. Uma pessoa transmite por sala; receber permissão não inicia captura.

O dono sair encerra a sala, mesmo quando outro membro está transmitindo. A saída do transmissor devolve a permissão ao dono sem iniciar mídia. Os nomes `host` e `viewer` ainda usados pelo transporte representam emissor e receptor; não definem autoridade administrativa no protocolo 2. O contrato anterior permanece disponível em salas separadas para a transição dos clientes 0.3/0.4.

O serviço mantém várias salas independentes ativas ao mesmo tempo, permitindo que grupos diferentes se reúnam separadamente. Cada cliente participa de uma sala por vez. O início concentra a criação e a entrada por código; o controle de saída encerra tracks, peers e socket da sala atual e retorna ao início. Convites recentes não são persistidos. Se o cliente tentar iniciar outra conexão antes de sair, o aplicativo pede confirmação antes de encerrar sua sessão atual. Política, permissões e migração em [salas.md](salas.md).

O Discorja separa três funções:

| Componente                     | Responsabilidade                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Processo principal do Electron | Janela do aplicativo, captura autorizada, configurações locais e atualizações.                          |
| Interface                      | Criar/entrar em salas, seleção e prévia da captura, controles e conexões WebRTC.                        |
| Sinalização WebSocket          | Criar e expirar salas, controlar participantes e encaminhar negociações entre anfitrião e espectadores. |

O processo principal usa isolamento de contexto e uma ponte de preload com operações específicas. A interface não recebe acesso genérico ao Node.js ou ao sistema de arquivos. A origem de produção do aplicativo é `app://discorja`.

## Organização do código

| Caminho                              | Papel                                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `src/electron/main.ts`               | Cria a janela, autoriza captura, lê/salva endpoint, protege IPC e integra o atualizador.            |
| `src/electron/preload.ts`            | Expõe apenas as operações tipadas de `DiscorjaAPI` à interface.                                     |
| `src/electron/config.ts`             | Valida endpoint e lista de servidores ICE do cliente.                                               |
| `src/renderer/app.ts`                | Coordena estado da janela, eventos e serviços de sala/captura.                                      |
| `src/renderer/views/`                | Componentes React (`.tsx`) da interface; só os painéis de perfil e qualidade ainda são strings.     |
| `src/renderer/ui/`                   | Eventos, acessibilidade, previews, efeitos, helpers HTML e ícones da interface.                     |
| `src/renderer/media/`                | WebRTC, captura de áudio, adaptação de qualidade e telemetria por peer.                             |
| `src/renderer/transport/`            | Conexão WebSocket de sinalização e validação das respostas.                                         |
| `src/renderer/state/`                | Persistência local de preferências, nome e qualidade.                                               |
| `src/renderer/styles/`               | `index.css` une o CSS legado (camada `legacy`) e o Tailwind; `app.css` mantém a ordem por área.     |
| `src/renderer/features/capture/`     | Seleção, preparação, ativação e publicação da captura, áudio filtrado e ciclo das faixas.           |
| `src/renderer/features/quality/`     | Leitura de controles, aplicação/rollback e atualização visual das métricas.                         |
| `src/renderer/features/session/`     | Conexão, snapshots, mensagens, peers WebRTC, membros, recepção de publicações, áudio e recuperação. |
| `src/renderer/features/settings/`    | Operações de configuração iniciadas pela interface.                                                 |
| `src/renderer/features/diagnostics/` | Exportação de relatórios de diagnóstico e logs locais.                                              |
| `src/renderer/features/updates/`     | Comandos de download, verificação e instalação de atualizações.                                     |
| `src/server/index.ts`                | Entrada do serviço: variáveis de ambiente, porta e encerramento.                                    |
| `src/server/config.ts`               | Valores padrão e validação das opções de execução e limites.                                        |
| `src/server/server.ts`               | Ciclo HTTP/WebSocket, estado das salas, permissões e encaminhamento.                                |
| `src/server/message-validation.ts`   | Valida e normaliza mensagens WebSocket recebidas antes do processamento.                            |
| `src/shared/`                        | Contratos, validação de snapshots, qualidade, logs e diagnósticos comuns.                           |

O fluxo de dependências é unidirecional: `shared` não depende das camadas do app; renderer e server podem usar `shared`; somente `main` chama operações privilegiadas do sistema e as expõe pelo preload. O servidor não importa a interface nem o Electron. Seu build pode rodar como processo Node.js ou container Linux. O pacote desktop inclui o processo principal e a interface, sem iniciar um servidor de sinalização embutido.

Para uma mudança nova, coloque markup puro em `renderer/views/`, persistência em `preference-store.ts`, comportamento de interface reutilizável em `ui/` e lógica de produto em `features/<domínio>/`. Deixe `app.ts` coordenar o estado compartilhado e conectar os módulos por interfaces estreitas; evite importar estado da aplicação de dentro de uma feature. Valide mensagens externas em `shared/validation.ts` ou `server/message-validation.ts`. O CSS base está em `style.css`; `app.css` é o ponto de entrada dos estilos de produto e importa arquivos por área em ordem de cascata. Preserve a sequência declarada nesse agregador quando mover regras entre arquivos.

### Migração para React e Tailwind

A interface foi migrada de templates de string para componentes React com Tailwind. Restam como strings só os painéis de Perfil e Transmissão em Configurações (`views/profile-settings.ts` e `views/quality.ts`):

- `ui/application/render-application.ts` renderiza `AppShell` em uma raiz React com `flushSync`, para que os passos depois do render (foco, rolagem, reprodução, métricas, avisos) leiam o DOM já atualizado.
- A sala usa `StreamVideo` (`views/room-parts.tsx`): o React mantém o mesmo `<video>` entre renders e só troca o `srcObject` quando o stream muda, então a reprodução e a tela cheia não reiniciam. `syncRoomPreviews` ainda pode pausar a prévia local e retomá-la.
- O diagnóstico (`views/diagnostics.tsx`) renderiza vazios os campos com `data-value` e `data-stat`; `patchMetrics` os preenche a cada medição, sem render. Não coloque conteúdo do React nesses elementos.
- O volume da transmissão renderiza a cada mudança para atualizar o percentual e o botão de silenciar; nenhum código escreve diretamente em elementos do React.
- Os painéis ainda em string passam por `LegacyHtml` (`ui/components/legacy-html.tsx`), que reconstrói o markup a cada render como o antigo `innerHTML`. Esses templates continuam responsáveis por escapar valores dinâmicos.
- Campos de texto e caixas de seleção usam `SyncedInput` (`ui/components/synced-input.tsx`): a digitação chega ao estado pelos ouvintes delegados sem re-renderizar, e cada render reaplica o valor do estado (por exemplo, ao descartar ou limpar um rascunho).
- Diálogos usam `Modal` e seus blocos em `views/modal.tsx`. Menus flutuantes usam `PopoverMenu` e `MenuItem` (`views/menu.tsx`). Algumas classes sem estilo continuam como ganchos: `modal-overlay`, `participant-card`, `participant-card-media` e `participant-photo-open` para a prévia de foto do participante; `member-menu` para o teclado; `multi-room-grid` para o layout da casca em `app-room-frame.css`; e `rail`, `profile-menu`, `source-option`, `source-groups`, `room-card`, `multi-room-header`, `live-stream-person`, `participant-card-caption`, `video-stage` e `stream-diagnostics` para os testes de smoke.
- Componentes React mantêm os atributos `data-action`, `id` e `data-section` que o roteador de ações, os testes de smoke e `accessibility.ts` usam. Os eventos continuam delegados na raiz `#app`.
- `styles/index.css` coloca o CSS legado na camada `legacy`, abaixo dos utilitários. O Tailwind só lê arquivos `.tsx` e não inclui o preflight. As cores do tema apontam para as variáveis existentes (`--bg`, `--surface`, `--purple`…), e `--spacing` é fixado em 4px porque o `:root` usa fonte de 14px. As variantes `compact` (janela até 1180px de largura ou 820px de altura), `short` e `touch` (`hover: none`) estão definidas ali.
- Ao migrar uma tela, remova do CSS legado as regras que passaram para utilitários. Classes compartilhadas (`button`, `settings-group`, `settings-row`, `text-input`) ficam no CSS até a última tela que as usa ser migrada.

## Ciclo de uma transmissão

1. O anfitrião abre uma conexão com a sinalização e cria uma sala com código aleatório de oito caracteres.
2. O anfitrião escolhe a fonte e inicia a captura. A interface mostra a prévia e o estado da transmissão.
3. Cada espectador entra pelo código. A sinalização encaminha ofertas, respostas e candidatos ICE entre os participantes autorizados.
4. O WebRTC estabelece uma conexão do anfitrião com cada espectador. O vídeo trafega diretamente ou por um TURN configurado nos clientes.
5. Parar a transmissão encerra a captura; fechar a sala invalida o convite e desconecta os espectadores. A sala também termina ao expirar ou perder o anfitrião.

As conexões de mídia WebRTC são criptografadas em trânsito. O serviço de sinalização ainda precisa ser confiável: ele conhece participantes e dados de negociação e controla o encaminhamento dessas mensagens. WSS protege a conexão entre cliente e servidor; não oferece autenticação de identidade dos amigos.

```mermaid
sequenceDiagram
    participant H as Anfitrião
    participant S as Sinalização
    participant E as Espectador
    H->>S: create-room (nome)
    S-->>H: room-created (código)
    Note over H: Seleciona fonte e inicia captura
    H->>S: host-state (sharing)
    E->>S: join-room (código, nome)
    S-->>E: room-joined (anfitrião e estado)
    S-->>H: viewer-joined
    H->>S: signal (oferta/ICE)
    S->>E: signal (oferta/ICE)
    E->>S: signal (resposta/ICE)
    S->>H: signal (resposta/ICE)
    H-->>E: Vídeo WebRTC direto ou via TURN
    H->>S: close-room
    S-->>E: room-closed
```

O código nasce na criação e só expira por falta de uso: enquanto houver um espectador ou uma transmissão na sala, o prazo é renovado (verificado a cada cerca de 10 segundos e a cada mensagem). O prazo `ROOM_TTL_MS` conta a partir do último momento em que a sala estava em uso, ou da criação se ninguém entrou. Parar vídeo muda o estado de compartilhamento; não altera o código. Cada participante pertence a uma sala por conexão e recebe um identificador aleatório de sessão.

### Contrato de sinalização

As mensagens são JSON em WebSocket. O contrato tipado está em `src/shared/protocol.ts`; mudanças nele precisam permanecer compatíveis entre desktop e servidor.

| Mensagem do cliente         | Responsabilidade                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `create-room` / `join-room` | Criar ou entrar com nome; entrada também informa código.                           |
| `signal`                    | Encaminhar oferta, resposta ou candidato ICE ao `peerId` autorizado na mesma sala. |
| `host-state`                | Anfitrião informa se está compartilhando.                                          |
| `kick`                      | Anfitrião remove a conexão do espectador indicado.                                 |
| `close-room`                | Anfitrião encerra a sala.                                                          |
| `leave-room`                | Participante sai; se for anfitrião, a sala termina.                                |

O contrato da tabela corresponde ao protocolo anterior, mantido para transição. No protocolo 2, criação, entrada, retomada e alterações de participantes retornam `room-state`; a negociação de mídia continua em `signal`. As razões de encerramento são `host-left`, `host-closed` e `expired` (os nomes históricos referem-se à saída ou encerramento pelo dono). HTTP expõe `/health`, `/api/stats` quando habilitada por credencial e `POST /api/report` para relatórios de erro por e-mail (desativada sem `REPORT_TO`; veja [implantacao.md](implantacao.md#relatórios-de-erro-por-e-mail)), além do upgrade WebSocket em `/` e `/ws`; não há API HTTP pública de gestão das salas.

O servidor verifica formato, tamanho, campos permitidos e autorização para encaminhar cada sinal. Não permite comunicação arbitrária entre salas ou entre espectadores. Essas verificações não autenticam a identidade informada no campo nome.

## Qualidade e recuperação

O anfitrião obtém uma captura de vídeo e a envia por uma `RTCPeerConnection` para cada espectador. Os perfis 720p/30, 1080p/30 e 1080p/60 definem limites de captura e de codificação. O orçamento total de vídeo é dividido entre os envios, e cada conexão mantém sua própria adaptação. Uma conexão com problemas não reduz, por esse motivo isolado, a captura compartilhada pelos demais.

O cliente coleta estatísticas de envio e recepção e usa observações sustentadas para reduzir ou recuperar a qualidade com intervalo entre mudanças. A interface preserva o elemento de vídeo ao atualizar o estado. A renegociação ICE tem tentativas limitadas. Quando a retomada da sala é recusada (`RESUME_REJECTED`, por exemplo porque o servidor reiniciou e perdeu as salas da memória) ou passa do prazo, o app volta sozinho para a mesma sala (`features/session/lifecycle/auto-rejoin.ts`): quem é dono recria a sala com o mesmo código (no mesmo grupo, se foi criada num grupo) e quem assiste entra de novo pelo código. São até quatro tentativas, após 1, 5, 15 e 30 s, o que cobre um servidor gratuito acordando; qualquer entrada, criação ou saída feita pela pessoa cancela a volta. A transmissão não reinicia sozinha: o dono é avisado para iniciá-la de novo, porque a captura exige uma ação explícita. Encerramento da sala pelo dono e convites invalidados não são restaurados.

Durante a transmissão, `stream.quality` resume nos logs, a cada 30 s e ao parar, só números e rótulos fixos: QPS e taxa médios, altura máxima, RTT, perda (por mil), quadros descartados, congelamentos, motivo de limitação predominante e se o vídeo é processado na GPU ou na CPU (`features/quality/quality-log.ts`).

A opção de prioridade usa `performance:priority`, que aceita só `high` ou `normal` e aplica `os.setPriority` apenas aos PIDs de `app.getAppMetrics()` (os processos do próprio Discorja), em "acima do normal" ou normal. O renderer pede `high` só enquanto transmite com a opção ligada.

Durante a captura, o aplicativo reduz a limitação de atividade em segundo plano no anfitrião. Isso evita depender dos timers normais de uma janela inativa; a taxa de atualização da fonte ainda depende do sistema e do aplicativo capturado.

O servidor continua encaminhando somente sinalização. TURN pode retransmitir uma conexão quando necessário, mas a arquitetura mantém um envio por espectador. Uma futura SFU alteraria o caminho da mídia e a responsabilidade pela banda, pela operação e pela privacidade. Veja [qualidade e estabilidade](qualidade.md) para os limites, prioridades e cenários de validação.

## Dados e acesso

Não há conta, histórico de salas ou gravação automática. As salas são mantidas na memória do servidor. O código funciona como convite enquanto a sala está aberta, e o anfitrião pode remover espectadores. A remoção encerra a conexão atual, mas a pessoa ainda pode entrar novamente com o código. Para revogar esse convite, feche a sala e crie outra. Compartilhe-o apenas com o grupo desejado.

| Dado                                      | Local e duração                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Código, participantes, estado e expiração | Memória de uma instância da sinalização, até encerrar/expirar ou reiniciar.                                     |
| IP e contadores de proteção               | Memória do serviço durante o controle de conexões/tentativas, sem banco incluído.                               |
| Endereço da sinalização                   | `settings.json` na pasta de dados do Electron, normalmente `%APPDATA%\Discorja`.                                |
| Atalhos globais                           | `settings.json` (`hotkeys`): ativação e combinação de cada ação; desativados por padrão.                        |
| Quadro da sala                            | Memória do servidor enquanto a sala existe; nada é gravado no computador nem no servidor.                       |
| Treino de mira                            | Armazenamento local da interface (`discorja.aim-best`): só o recorde de pontos.                                 |
| Avisos sonoros                            | Armazenamento local da interface (`discorja.sound-preferences`): ligado, volume e tipos de aviso.               |
| Nome e preferências de qualidade          | Armazenamento local da interface; não são enviados para uma conta. O nome informado entra no protocolo da sala. |
| Servidores e credenciais ICE              | Ambiente do cliente ao iniciar e configuração em memória; não há editor/renovação automática.                   |
| Quadros da tela                           | Captura e caminho de mídia WebRTC, direto ou via TURN; sem gravação automática pelo sistema.                    |
| Destino de atualização e publicador       | Metadados públicos no pacote gerado. Chave privada, senha e token pertencem ao ambiente do build.               |

Variáveis de ambiente de endpoint prevalecem sobre o valor salvo ao iniciar. `.env` só é carregado automaticamente pelos comandos de desenvolvimento. Mantenha separados os ambientes de cliente, servidor e build para evitar supor que uma configuração seja distribuída a todos.

Escolher uma janela ou monitor concede aos participantes acesso ao conteúdo visível naquela fonte. Revise a prévia e feche informações privadas antes de iniciar. Um espectador pode registrar o conteúdo com ferramentas próprias; o aplicativo não consegue impedir isso.

O som opcional do computador usa o loopback do Windows; a opção de exclusão do Discord troca essa faixa por captura WASAPI do áudio do sistema excluindo a árvore de processos do aplicativo Discord. O helper envia PCM localmente ao renderer, que o adapta a uma faixa WebRTC; não grava o conteúdo nem silencia a reprodução local. A captura só começa por ação do anfitrião. Se a API nativa falhar, o app permanece em vídeo sem áudio. O microfone continua negado; ver [áudio e Discord](audio.md). A câmera só é liberada, sem áudio, depois que a pessoa clica em **Abrir câmera** em Configurações › Perfil; o quadro tirado vira a foto de perfil, o fluxo é encerrado e nunca entra em uma transmissão.

### Atalhos globais

Configurações › Atalhos ativa um atalho que funciona com o app minimizado: **Ligar ou desligar a transmissão** (padrão `Ctrl+Alt+S`). Se a pessoa não está transmitindo, ele transmite a tela e o áudio escolhidos na mesma página; se está, ele para a transmissão. A tela pode ser a do mouse (padrão), a principal ou um monitor específico, e o áudio pode ser com som, sem o Discord (a mesma captura filtrada do botão) ou sem som. Essas opções ficam em `hotkeys.share` no `settings.json`, são validadas por `validateShareOptions` e, num arquivo antigo sem elas, assumem o padrão. A lista de monitores vem de `hotkeys:screens`, que só lê `screen.getAllDisplays()` e não captura nada. O atalho fica desativado até a pessoa ligá-lo, e pressioná-lo conta como a ação explícita que inicia a captura. O processo principal registra a tecla com `globalShortcut` e envia ao renderer só o nome da ação (`hotkeys:trigger`); o renderer usa o mesmo fluxo do botão, que confere sala, papel, ocupação e limite de publicadores. Toques repetidos enquanto a transmissão começa são ignorados. A tela é obtida por `capture:hotkey-source`, que lê a escolha salva no processo principal (o renderer não indica a tela), resolve o monitor com `resolveHotkeyScreen` e cria a mesma seleção curta de uso único exigida pelo seletor de fontes. Para a tela do mouse ou a principal, um monitor ausente cai para a principal ou a primeira disponível. Um monitor específico que não está mais conectado responde `screen-missing`, e o atalho mostra um erro com o nome salvo da tela em vez de transmitir outra. Como a tecla chega à página por IPC, o Chromium não vê um gesto do usuário em `getDisplayMedia`; o processo principal, que recebeu a tecla, vincula o pressionamento à tela resolvida logo depois (`HotkeyCaptureGesture`, válido por 5 segundos em cada etapa, somente para aquela tela), e só essa seleção dispensa o gesto no `setDisplayMediaRequestHandler`. Até a 0.14 a falta do gesto fazia o pedido ser recusado como cancelamento. Se o som do computador não iniciar (`NotReadableError`), a captura tenta uma vez só com vídeo, avisa a pessoa e a mensagem de sucesso não promete áudio. Isso vale também para o botão.

A tecla é validada em `src/shared/hotkeys.ts`, ao gravar e em `hotkeys:save`. Qualquer letra, número, F1–F24, teclas de navegação, Espaço, Enter, teclado numérico, Print Screen, Scroll Lock e teclas de mídia e volume podem ser usadas sozinhas ou com Ctrl, Alt e Shift. São recusadas a tecla Windows, pontuação (que muda com o layout do teclado), Tab e Esc sozinhos (usados para navegar e cancelar a gravação) e combinações do Windows (`Alt+F4`, `Alt+Tab`, `Alt+Esc`, `Ctrl+Esc`, `Ctrl+Shift+Esc`, `Ctrl+Alt+Delete`). Teclas sem Ctrl ou Alt (exceto F1–F24) e `Ctrl+Alt` com teclas que viram caracteres de AltGr no ABNT2 (Q, W, E, C e números) são aceitas com um aviso, porque deixam de funcionar nos outros programas. Configurações salvas na versão com dois atalhos passam a usar a combinação de "Transmitir tela principal" no atalho único. Enquanto a pessoa grava uma tecla, `hotkeys:pause` desliga o atalho por no máximo 30 segundos. Uma tecla já usada por outro programa aparece como indisponível.

### Avisos sonoros

Configurações › Sons controla avisos curtos tocados só no computador local: entrar e sair da sala, outra pessoa entrar ou sair, uma transmissão começar ou parar (inclusive a própria) e um novo espectador da sua transmissão. Os tons são sintetizados com Web Audio em `features/sounds/`; nenhum arquivo de som de terceiros é distribuído. O renderer compara o estado da sala a cada renderização (`roomSoundCues`) e toca no máximo um aviso por mudança, sem repetir o mesmo aviso em menos de 400 ms. Ao entrar numa sala, toca um único aviso de entrada, e não um por pessoa já presente. Os avisos vêm ligados, podem ser desligados por tipo e têm volume próprio, independente do volume de quem se assiste. Quando a transmissão inclui o som do computador, o loopback do Windows captura os avisos como qualquer outro som do sistema, e os espectadores também os ouvem.

### Treino de mira

O botão de alvo na barra lateral liga o treino de mira (`features/aim-trainer/`), um jogo individual e local: alvos aparecem, encolhem e somem; acertar mais cedo dá mais pontos, e acertos seguidos formam um combo que vale até o dobro. Cada rodada dura 30 segundos. O treino é uma camada transparente sobre a janela inteira, com um brilho roxo nas bordas: a interface e a transmissão continuam visíveis, mas o resto do app fica `inert`, então nenhum clique ou foco chega a botões como "Encerrar sala"; só os controles da janela continuam disponíveis. Ele é desligado apenas pelo botão "Desligar treino". Espaço, Enter ou um clique começam ou continuam a rodada, R reinicia a qualquer momento e Esc pausa; a perda de foco da janela ou a janela minimizada também pausam. Os sons do treino seguem a configuração de Sons. Com `prefers-reduced-motion`, os alvos não encolhem e os efeitos de partículas não aparecem. A sala, a transmissão e os atalhos globais seguem ativos. Nada é enviado à sala; apenas o recorde fica salvo no computador.

### Quadro da sala

O botão "Quadro" da sala abre um quadro de 64×36 pixels pintado por todos da sala ao mesmo tempo (`features/room-board/`, `src/shared/board.ts` e `src/server/room-board.ts`). Ele usa a mesma camada transparente do treino de mira, com brilho verde-menta nas bordas: a interface e a transmissão continuam visíveis, o resto do app fica `inert`, e fechar o quadro (botão ou Esc) não tira ninguém da sala. Clicar ou arrastar pinta, o botão direito apaga, os números 1 a 0 escolhem cores e E escolhe a borracha. Há 16 cores fixas; a tinta de cada pessoa é limitada e se recarrega com o tempo.

O quadro existe só na memória do servidor, criado quando alguém o abre pela primeira vez e descartado quando a sala fecha. Mensagens (salas com várias transmissões):

- `board-open` / `board-close`: entra e sai da lista de quem recebe o quadro. A resposta a `board-open` é `board-state`, com as células em base64 (um byte por célula, 0 = vazia) e quantas pessoas estão com o quadro aberto.
- `board-paint`: até 48 pixels `[x, y, cor]`. O servidor confere posição, cor e a tinta da pessoa (40 pixels de reserva, 8 por segundo) e descarta o excedente; o app gasta menos (32 e 6 por segundo) para não perder pixels.
- `board-clear`: só dono ou moderador; os outros recebem `FORBIDDEN`.
- `board-pixels`: mudanças agrupadas a cada 100 ms, enviadas só a quem está com o quadro aberto. Uma limpeza ou mais de 512 mudanças enviam o quadro inteiro.

O servidor só envia mensagens do quadro a quem pediu `board-open`, então aplicativos antigos não as recebem. Servidores antigos respondem `INVALID_MESSAGE` a `board-open`; o app pergunta uma única vez por sala e conexão, já que esses servidores encerram a conexão após algumas mensagens desconhecidas, e mostra "Atualize o servidor". `board-paint` não é registrado mensagem a mensagem nos logs, e o conteúdo do quadro nunca é registrado.

O aplicativo não inclui aprovação individual de novos participantes, senha adicional, recuperação de sala após reinício, emissão automática de credenciais TURN, múltiplos anfitriões, SFU ou transmissão de câmera. A interface mostra o estado da captura e mantém o controle de parar disponível durante a transmissão.

## Segurança do aplicativo e do serviço

A janela usa sandbox, isolamento de contexto, `nodeIntegration` desativado e política de conteúdo restrita. O processo principal valida o remetente das chamadas IPC e aceita somente a interface local esperada. A ponte permite obter fontes (incluindo a tela principal), selecionar/cancelar captura, salvar endpoint e atalhos globais, copiar código e consultar/aplicar atualização; ela não oferece execução genérica de comandos ou leitura arbitrária de arquivos.

A lista de fontes é gerada pelo processo principal. A seleção tem validade curta e uso controlado; a captura depende dessa seleção explícita e de solicitação de vídeo autorizada. O microfone é negado. A câmera só é aceita em pedidos de vídeo sem áudio, usados pelo editor de foto de perfil após ação explícita; ela não é uma fonte de compartilhamento. Navegação e abertura de conteúdo remoto não devem ser usadas para inserir código na interface privilegiada.

A sinalização aplica validação e limites de carga/tentativas e verifica `Origin`. O campo `Origin` não é autenticação: um cliente próprio pode enviá-lo. O código de convite também não substitui contas ou autorização persistente. Os limites usam o IP TCP; o proxy deve ser considerado ao dimensionar o uso. Veja [implantação](implantacao.md).

Não coloque segredos em `DISCORJA_ICE_SERVERS` esperando ocultá-los do usuário do computador. Credenciais de TURN precisam ter duração e consumo limitados. Não registre códigos, SDP, ICE ou conteúdo capturado para diagnosticar problemas comuns.

O atualizador de produção exige metadados de release e verifica o hash do download. A assinatura é opcional: quando há publicador configurado no pacote, também exige a assinatura Windows correspondente. A integração dos dois modos é descrita em [releases](releases.md). O fluxo de captura e as regras de conexão não comprovam, sozinhos, funcionamento de uma atualização instalada real.

## Falhas e evolução

Queda do vídeo com sinalização disponível pode disparar recuperação ICE limitada. Queda da sinalização faz o cliente limpar a sessão; a aplicação não recaptura a tela nem recupera automaticamente o convite antigo. Encerramento da sala e saída do anfitrião liberam a captura e as conexões. Reiniciar a sinalização elimina o estado em memória.

Para ampliar o público, uma SFU e autenticação/credenciais temporárias automatizadas seriam mudanças de arquitetura. Para múltiplas réplicas da sinalização, seria necessário compartilhar estado ou rotear salas e tratar falhas. Acrescentar réplicas, TURN ou bitrate não implementa essas funções por si só.

## Referências

- [Captura de tela no Electron](https://www.electronjs.org/docs/latest/api/desktop-capturer)
- [Segurança no Electron](https://www.electronjs.org/docs/latest/tutorial/security)
- [Conexões WebRTC](https://webrtc.org/getting-started/peer-connections)
