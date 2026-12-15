import type { ContentPlanAiShare, ContentPlanForm, ContentPlanMaterialCheck } from './conteudo.js';
import { CONTENT_PLAN_FORMS, CONTENT_PLAN_FORMS_THAT_CREATE } from './conteudo.js';

// O custo e a franquia de cada forma de criar as peças (PC18; `plano-conteudo.md` §19.2, §19.5 e §19.9; D-PC-84, D-PC-89 e
// D-PC-96; as notas 1 a 7 do P51 v3), por formato, sobre a conferência do material do pedido. Uma função só: a gaveta
// "Planejar conteúdo" a usa na opção de cada forma (recalculada quando o intervalo, o mix, a parte ou o "Ajustar também os
// originais" mudam) e o servidor a usa na estimativa do plano (V74). É ESTIMATIVA ("perto de"): o Estrategista decide o
// pilar de cada peça depois. Aqui, a peça que falta vira criada nas formas 3 a 5 (no lugar do produto sem foto, um post sem
// produto: D-PC-88); a parte da forma 4 vai primeiro às fotos, depois aos Stories, aos carrosséis e por último aos Reels; e
// na forma 5 toda peça é criada (o produto com foto ganha o cenário feito pela IA, que gasta a mesma imagem). Os preços são
// os da §19.9 (o medido tem a data lá); a franquia conta 1 imagem por peça e 6 s por vídeo.

/** O custo de IA do Liame de cada parte, em dólar (§19.9). A chave da empresa cobra o provedor à parte (W15). */
export const CUSTO_DAS_PARTES_USD = {
  /** O calendário (Estrategista), por peça: US$ 0,14 com 20 itens (12/12/2026). */
  calendario: 0.007,
  /** O texto do post do feed e o Compliance do texto (18.9). */
  textoDoFeed: 0.014,
  /** O texto do Story [estimativa: o mesmo do texto do post]. */
  textoDoStory: 0.008,
  /** A foto ajustada: a receita e o Compliance da imagem (07/12/2026). */
  imagemAjustada: 0.014,
  /** A imagem criada: a parte do Liame (W15g). */
  imagemCriada: 0.014,
  /** O vídeo criado: a parte do Liame (W15g). */
  videoCriado: 0.027,
  /** O carrossel criado: a imagem e o texto dos cartões [estimativa]. */
  carrosselCriado: 0.024,
  /** A leitura da direção [estimativa: de US$ 0,01 a 0,02]. */
  leituraDaDirecao: 0.015,
} as const;

/** Os segundos de um vídeo criado no plano (4, 6 ou 8 na W15g; o plano usa 6). */
export const SEGUNDOS_DO_VIDEO_CRIADO = 6;
/** Até esta parte das peças sem material, a saída recomendada é "Montar com o que tem" (nota 1 do P51 v3). */
export const FALTA_PARA_MONTAR_COM_O_QUE_TEM = 0.2;

export type SaidaRecomendada = 'montar_com_o_que_tem' | 'montar_e_pedir';

export interface EntradaDasFormas {
  /** A conferência do material do pedido: o que sai com a marca, o que o Liame monta e o que falta, por formato. */
  conferencia: Pick<ContentPlanMaterialCheck, 'formats'>;
  /** Por onde criar (a chave da empresa, o DMS Graph) ou nula, sem fonte: as formas 3 a 5 ficam desligadas. */
  fonte: 'chave' | 'graph' | null;
  /** A fonte cria vídeo (o Reels criado); sem ela, o Reels que falta espera material. */
  video: boolean;
  /** O que resta da franquia do DMS Graph no mês; nulo pela chave (sem franquia) ou quando não se sabe. */
  restam: { imagens: number; segundos: number } | null;
  /** A parte da forma 4 (D-PC-85). */
  parte: ContentPlanAiShare;
  /** "Ajustar também os originais", nas formas 3 e 4. */
  ajustar: boolean;
  /** O pedido tem direção: a leitura soma ao custo. */
  direcao: boolean;
}

export interface CustoDaForma {
  forma: ContentPlanForm;
  /** As formas 1 e 2 sempre; as formas 3 a 5 só com a fonte para criar. */
  disponivel: boolean;
  /** As peças do plano. */
  pecas: number;
  /** As peças que a IA cria e cabem (na franquia, ou pela chave). */
  criadas: number;
  /** As fotos que a IA ajusta e cabem. */
  ajustadas: number;
  /** As peças que esperam material: o que falta nas formas 1 e 2, e o que não coube ou não se cria nas outras. */
  esperamMaterial: number;
  imagens: { pedidas: number; cabem: number };
  videos: { pedidos: number; cabem: number; segundos: number };
  /** O custo de IA do Liame, em dólar (sem o preço do provedor pela chave). */
  usd: number;
  /** A saída que a conferência recomendaria (nota 1 do P51 v3). */
  saida: SaidaRecomendada;
}

export interface CustoDasFormas {
  formas: Record<ContentPlanForm, CustoDaForma>;
  /** "Para quem está começando" (D-PC-84): o material cobre menos da metade das peças. Nunca marca a forma. */
  comecando: boolean;
  /** As peças do plano e as que têm material da marca (a conta da etiqueta). */
  pecas: number;
  comMaterial: number;
}

/** As fontes de uma peça com foto (as que a IA pode ajustar): a foto, o carrossel de fotos e a foto no Story. */
const FONTES_COM_FOTO = new Set(['foto', 'carrossel_de_fotos', 'foto_no_story']);
/** A ordem em que a parte da forma 4 troca o material pela peça criada: o mais barato primeiro. */
const ORDEM_DA_PARTE = ['foto', 'story', 'carrossel', 'reels'] as const;

interface DoFormato {
  formato: string;
  comMaterial: number;
  /** As peças que faltam por falta de material (a falta pela função desligada sai do plano). */
  falta: number;
  ajustaveis: number;
}

function porFormato(c: Pick<ContentPlanMaterialCheck, 'formats'>): DoFormato[] {
  return c.formats.map((f) => {
    const comMaterial = f.from_brand + f.assembled + f.ai_adjusted;
    const falta = f.reason === 'sem_material' ? f.missing : 0;
    const ajustaveis = Math.min(
      comMaterial,
      f.sources.filter((s) => FONTES_COM_FOTO.has(s.kind)).reduce((n, s) => n + s.count, 0),
    );
    return { formato: f.format, comMaterial, falta, ajustaveis };
  });
}

const ehFeed = (formato: string) => formato !== 'story';
const arred = (usd: number) => Math.round(usd * 1000) / 1000;

/** O custo e a franquia das cinco formas, para a conferência do material dada (a mesma conta na tela e no servidor). */
export function custoDasFormas(e: EntradaDasFormas): CustoDasFormas {
  const fs = porFormato(e.conferencia);
  const pecas = fs.reduce((n, f) => n + f.comMaterial + f.falta, 0);
  const comMaterial = fs.reduce((n, f) => n + f.comMaterial, 0);
  const faltaTotal = fs.reduce((n, f) => n + f.falta, 0);
  const feed = fs.filter((f) => ehFeed(f.formato)).reduce((n, f) => n + f.comMaterial + f.falta, 0);
  const stories = pecas - feed;
  const saida: SaidaRecomendada = faltaTotal / Math.max(pecas, 1) <= FALTA_PARA_MONTAR_COM_O_QUE_TEM ? 'montar_com_o_que_tem' : 'montar_e_pedir';
  const base =
    pecas * CUSTO_DAS_PARTES_USD.calendario +
    feed * CUSTO_DAS_PARTES_USD.textoDoFeed +
    stories * CUSTO_DAS_PARTES_USD.textoDoStory +
    (e.direcao ? CUSTO_DAS_PARTES_USD.leituraDaDirecao : 0);
  const daFranquia = e.fonte === 'graph' && e.restam;

  const conta = (forma: ContentPlanForm): CustoDaForma => {
    const cria = CONTENT_PLAN_FORMS_THAT_CREATE.includes(forma);
    const disponivel = !cria || e.fonte !== null;
    // Sem a fonte, as formas 3 a 5 ficam desligadas; a conta delas é a da forma 2 (é o que sairia sem criar).
    const criando = cria && disponivel;
    // O que a IA cria, por formato: as imagens (foto, Story, carrossel) e os vídeos (Reels).
    const criar: Record<string, number> = {};
    const trocadas: Record<string, number> = {};
    let semCriar = 0;
    if (criando) {
      for (const f of fs) {
        if (f.formato === 'reels' && !e.video) {
          semCriar += f.falta;
          continue;
        }
        criar[f.formato] = forma === 'tudo_ia' ? f.comMaterial + f.falta : f.falta;
        trocadas[f.formato] = forma === 'tudo_ia' ? f.comMaterial : 0;
      }
      if (forma === 'misturar') {
        // A parte mínima (D-PC-85): o que já se cria conta; o resto troca o material pela peça criada, na ordem barata.
        let alvo = Math.round((e.parte / 100) * pecas) - Object.values(criar).reduce((n, x) => n + x, 0);
        for (const formato of ORDEM_DA_PARTE) {
          if (alvo <= 0) break;
          if (formato === 'reels' && !e.video) continue;
          const f = fs.find((x) => x.formato === formato);
          if (!f) continue;
          const n = Math.min(alvo, f.comMaterial);
          criar[formato] = (criar[formato] ?? 0) + n;
          trocadas[formato] = n;
          alvo -= n;
        }
      }
    }
    const nTrocadas = (formato: string) => trocadas[formato] ?? 0;
    // As fotos que a IA ajusta: na forma 2, e nas 3 e 4 com "Ajustar também os originais" (sem a peça trocada); sem a
    // fonte, as formas 3 a 5 ajustam como a 2.
    const ajusta = forma === 'ajustes' || (cria && (!criando || ((forma === 'completar' || forma === 'misturar') && e.ajustar)));
    const pedeAjuste = ajusta ? fs.reduce((n, f) => n + Math.max(0, f.ajustaveis - nTrocadas(f.formato)), 0) : 0;
    const imagensCriadas = Object.entries(criar).filter(([formato]) => formato !== 'reels').reduce((n, [, x]) => n + x, 0);
    const carrosseisCriados = criar['carrossel'] ?? 0;
    const videosPedidos = criar['reels'] ?? 0;
    // A franquia (D-PC-89; nota 7): as imagens pela ordem dos dias (os ajustes e as criações juntos), depois os vídeos; o
    // que não cabe segue a forma de baixo. Na proporção: as criações e os ajustes perdem na mesma medida.
    const pedidas = pedeAjuste + imagensCriadas;
    const cabemImg = daFranquia ? Math.max(0, Math.min(pedidas, e.restam!.imagens)) : pedidas;
    const fator = pedidas > 0 ? cabemImg / pedidas : 1;
    const ajustadas = Math.round(pedeAjuste * fator);
    const criadasImg = cabemImg - ajustadas;
    const cabemVid = daFranquia ? Math.max(0, Math.min(videosPedidos, Math.floor(e.restam!.segundos / SEGUNDOS_DO_VIDEO_CRIADO))) : videosPedidos;
    // O que não coube: a peça trocada volta ao material; a que faltava espera material (na mesma proporção).
    const faltavamImg = criando ? fs.filter((f) => f.formato !== 'reels').reduce((n, f) => n + f.falta, 0) : 0;
    const faltavamVid = criando && e.video ? (fs.find((f) => f.formato === 'reels')?.falta ?? 0) : 0;
    const fatorVid = videosPedidos > 0 ? cabemVid / videosPedidos : 1;
    const naoCouberam = Math.round(faltavamImg * (1 - fator)) + Math.round(faltavamVid * (1 - fatorVid));
    const esperamMaterial = criando ? semCriar + naoCouberam : saida === 'montar_com_o_que_tem' ? 0 : faltaTotal;
    const parteDoCarrossel = imagensCriadas > 0 ? Math.round((carrosseisCriados * criadasImg) / imagensCriadas) : 0;
    const usd =
      base +
      ajustadas * CUSTO_DAS_PARTES_USD.imagemAjustada +
      (criadasImg - parteDoCarrossel) * CUSTO_DAS_PARTES_USD.imagemCriada +
      parteDoCarrossel * CUSTO_DAS_PARTES_USD.carrosselCriado +
      cabemVid * CUSTO_DAS_PARTES_USD.videoCriado;
    return {
      forma,
      disponivel,
      pecas,
      criadas: criadasImg + cabemVid,
      ajustadas,
      esperamMaterial,
      imagens: { pedidas, cabem: cabemImg },
      videos: { pedidos: videosPedidos, cabem: cabemVid, segundos: cabemVid * SEGUNDOS_DO_VIDEO_CRIADO },
      usd: arred(usd),
      saida,
    };
  };

  const formas = Object.fromEntries(CONTENT_PLAN_FORMS.map((f) => [f, conta(f)])) as Record<ContentPlanForm, CustoDaForma>;
  return { formas, comecando: pecas > 0 && comMaterial < pecas / 2, pecas, comMaterial };
}
