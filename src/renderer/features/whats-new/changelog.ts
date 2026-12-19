export type ChangeKind = 'novo' | 'melhoria' | 'correção';

export interface ChangelogEntry {
  version: string;
  date: string;
  items: { kind: ChangeKind; text: string }[];
}

/** Notes shown in "Novidades do Discorja", newest first. Add one per release. */
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: '0.15.0',
    date: '2026-12-19',
    items: [
      {
        kind: 'novo',
        text: 'Processar o vídeo na GPU (placa de vídeo) ou na CPU (processador): escolha a que o jogo menos usa em Configurações › Qualidade. Dá para trocar durante a transmissão.',
      },
      {
        kind: 'novo',
        text: 'O atalho de transmissão agora deixa escolher a tela (a do mouse, a principal ou uma específica) e o som (com som, sem o Discord ou sem som) em Configurações › Atalhos.',
      },
      {
        kind: 'novo',
        text: 'Prioridade alta opcional durante a transmissão, para o Discorja disputar menos com o jogo.',
      },
      {
        kind: 'melhoria',
        text: 'Se a conexão com o servidor cair, o app tenta voltar sozinho para a mesma sala.',
      },
      {
        kind: 'melhoria',
        text: 'Quando o processador ou a placa de vídeo está no limite, a transmissão reduz resolução e quadros por segundo, sem cortar a taxa de envio.',
      },
      {
        kind: 'correção',
        text: 'O atalho volta a iniciar a transmissão, e, se o som do computador falhar, ela segue só com vídeo em vez de dar erro.',
      },
    ],
  },
  {
    version: '0.14.0',
    date: '2026-12-11',
    items: [
      {
        kind: 'novo',
        text: 'Quadro da sala: pinte junto com quem está na sala, num quadro transparente por cima do app. Clique para pintar, botão direito para apagar, 1 a 0 escolhem cores e Esc fecha.',
      },
      {
        kind: 'novo',
        text: 'Treino de mira: clique nos alvos por 30 segundos sem sair da sala, com combo e recorde. Fica no alvo da barra lateral.',
      },
      {
        kind: 'novo',
        text: 'Atalho global: uma tecla liga ou desliga a transmissão da tela onde está o mouse. Escolha qualquer tecla em Configurações › Atalhos.',
      },
      {
        kind: 'novo',
        text: 'Avisos sonoros quando alguém entra, sai ou começa a transmitir, com volume próprio em Configurações › Sons.',
      },
    ],
  },
  {
    version: '0.13.1',
    date: '2026-11-15',
    items: [
      {
        kind: 'melhoria',
        text: 'Transmitir jogando pesa menos: no formato Automático, o app prefere a codificação por hardware quando o sistema indica suporte (H264, VP9 ou AV1).',
      },
      {
        kind: 'melhoria',
        text: 'Modo leve: enquanto você transmite ou com o Discorja em segundo plano, as animações e os desfoques da interface pausam. O vídeo enviado não muda.',
      },
      {
        kind: 'melhoria',
        text: 'Transmissão avisa quando o QPS passa de 60, que exige mais do computador. Se o jogo perder desempenho, use 60 ou 30.',
      },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-11-14',
    items: [
      {
        kind: 'novo',
        text: 'Relatório de erro: envie os logs por e-mail pelo botão acima do seu perfil, em Configurações › Diagnóstico ou na notificação de erro. Você vê o que será enviado e confirma antes.',
      },
      {
        kind: 'correção',
        text: 'Quem perdia a conexão depois de um tempo na sala agora volta como a mesma pessoa, sem aparecer duplicado e sem a sala fechar para todos.',
      },
      {
        kind: 'correção',
        text: 'Configurações abrem direto no lugar, sem os blocos deslizarem pela tela.',
      },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-10-25',
    items: [
      {
        kind: 'novo',
        text: 'Logo nova: o Forja, com chifres e olhar determinado, no lilás do Discorja.',
      },
      {
        kind: 'novo',
        text: 'Configurações ocupam a janela inteira, com seções para Perfil, Transmissão, Conexão, Atualizações e Diagnóstico. "Voltar" ou Esc retornam para onde você estava.',
      },
      {
        kind: 'melhoria',
        text: 'Editar perfil agora fica em Configurações › Perfil, com uma prévia de como você aparece em "Online agora" e na sala.',
      },
      {
        kind: 'melhoria',
        text: 'Alterações no perfil ou no servidor mostram uma barra com "Salvar alterações" e "Descartar".',
      },
      {
        kind: 'melhoria',
        text: 'Transmissão: resolução, QPS e tipo de conteúdo são escolhidos com um clique. As opções de QPS agora são 30, 60, 75, 90 e 120; quem usava 45 ou 70 passa para 30 ou 75.',
      },
      {
        kind: 'melhoria',
        text: 'O Início conecta mais rápido quando o servidor gratuito está dormindo e volta sozinho se ele adormecer de novo.',
      },
      {
        kind: 'novo',
        text: '"Online agora" mostra a foto de perfil de cada pessoa, inclusive de quem já está numa sala do grupo.',
      },
      {
        kind: 'correção',
        text: '"Tirar foto" só aparece com a câmera aberta.',
      },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-10-25',
    items: [
      {
        kind: 'novo',
        text: 'Grupos: crie um grupo para os calvos, mande o convite e veja as salas abertas por quem está nele.',
      },
      {
        kind: 'novo',
        text: 'Novo Início: as salas ficam dentro dos grupos e você entra com um clique, sem digitar código.',
      },
      {
        kind: 'novo',
        text: 'Lateral com a logo, os seus grupos e a sua foto, que abre "Editar perfil" e "Configurações".',
      },
      {
        kind: 'novo',
        text: '"Online agora" mostra quem está no grupo, inclusive quem já está em uma sala.',
      },
      {
        kind: 'novo',
        text: 'Fotos de perfil em GIF animado e botão "Procurar GIFs no GIPHY".',
      },
      {
        kind: 'novo',
        text: 'Novidades do Discorja: veja o que mudou a cada atualização.',
      },
      {
        kind: 'melhoria',
        text: 'Clique com o botão direito em um campo para colar o que você copiou.',
      },
      {
        kind: 'melhoria',
        text: 'Aviso "Acordando o servidor…" quando o servidor gratuito estava dormindo, com mais tempo para conectar.',
      },
      {
        kind: 'melhoria',
        text: 'Transmissões continuam durante quedas curtas da conexão com o servidor.',
      },
      {
        kind: 'melhoria',
        text: 'Fotos de perfil com mais qualidade nas salas novas.',
      },
      {
        kind: 'melhoria',
        text: 'Entrar e criar salas por código saiu do aplicativo: use o convite do grupo.',
      },
      {
        kind: 'correção',
        text: '"Cancelar" no perfil agora descarta as alterações.',
      },
      {
        kind: 'correção',
        text: 'A câmera do perfil não desliga mais sozinha.',
      },
      {
        kind: 'correção',
        text: 'Foco e teclado corrigidos no aviso de atualização e na foto ampliada.',
      },
      {
        kind: 'correção',
        text: 'Fonte do aplicativo instalado e encerramento do áudio filtrado.',
      },
    ],
  },
  {
    version: '0.9.12',
    date: '2026-10-20',
    items: [
      {
        kind: 'novo',
        text: 'Códigos de sala personalizados e botão para usar o último código.',
      },
      {
        kind: 'novo',
        text: 'Controles de janela para minimizar, maximizar e fechar.',
      },
      {
        kind: 'melhoria',
        text: 'Validação do código da sala e mensagens de conexão mais claras.',
      },
    ],
  },
];
