import type { AiKeyProvider } from '@liame/contracts';
import { NOME_DO_PROVEDOR, type TipoDoAviso } from './chave-da-empresa.js';

// Os e-mails da chave de IA ao Dono (A7, W15e; D-A7-120; o e-mail do P52). Nenhum leva a chave, nem os 4 últimos
// caracteres: o e-mail pode ser lido por quem não é o Dono. Cada um diz o que aconteceu, o que muda e o que fazer, e
// termina com "se não foi você, apague a chave no provedor".

/** O caminho da tela da chave (Contas conectadas › Chave de IA da empresa). */
export const CAMINHO_DA_CHAVE = '/contas#chave-de-ia';
/** Tentativas de envio de cada entrega antes de desistir (a que falhou volta na próxima volta da rotina). */
export const TENTATIVAS_DO_AVISO_DA_CHAVE = 5;

export type EntradaDoEmail = {
  tipo: TipoDoAviso;
  provider: AiKeyProvider;
  nome: string;
  empresa: string;
  /** Quando aconteceu, já no fuso da empresa ("07/12 às 09:12"). */
  quando: string;
  motivo: 'recusada' | 'sem_credito' | null;
  /** "Usar a do Liame se a minha cair" ligada (só a Anthropic). */
  reserva: boolean;
  /** O teto próprio do mês, em dólar, já escrito ("US$ 50,00"). */
  teto: string;
  link: string;
};

const SE_NAO_FOI = (provedor: string) => `Se não foi você, apague a chave no Liame e na ${provedor}, e troque a senha da sua conta.`;
const SEM_A_CHAVE = 'A chave não vai neste e-mail, nem os 4 últimos caracteres.';

export function emailDaChave(e: EntradaDoEmail): { subject: string; text: string } {
  const p = NOME_DO_PROVEDOR[e.provider];
  const rodape = `${SEM_A_CHAVE}\n${SE_NAO_FOI(p)}\n\nAbrir Contas conectadas: ${e.link}`;
  switch (e.tipo) {
    case 'informada':
      return {
        subject: `A chave de IA da ${e.empresa} na ${p} foi informada`,
        text: `${e.nome}, em ${e.quando} a chave de IA da ${e.empresa} na ${p} foi conferida e guardada no cofre do Liame.\n\nO que muda: o texto da IA passa a ir pela chave da empresa, fora da franquia do plano, com o teto próprio de ${e.teto} por mês. A fatura é da ${p}.\n\n${rodape}`,
      };
    case 'trocada':
      return {
        subject: `A chave de IA da ${e.empresa} na ${p} foi trocada`,
        text: `${e.nome}, em ${e.quando} a chave de IA da ${e.empresa} na ${p} foi trocada. A nova foi conferida antes, e a antiga saiu do cofre do Liame.\n\nA antiga continua viva na ${p}: apague lá também, se não for mais usar.\n\n${rodape}`,
      };
    case 'apagada':
      return {
        subject: `A chave de IA da ${e.empresa} na ${p} foi apagada`,
        text: `${e.nome}, em ${e.quando} a chave de IA da ${e.empresa} na ${p} foi apagada do Liame.\n\nO que muda: o texto da IA volta à chave do Liame, dentro da franquia do plano.\n\nA chave continua viva na ${p}: apague lá também.\n\n${rodape}`,
      };
    case 'caiu': {
      const porque = e.motivo === 'sem_credito' ? 'a conta da empresa está sem crédito ou bateu o limite de gasto' : 'a chave não vale mais (apagada, vencida ou sem permissão)';
      const resolver =
        e.motivo === 'sem_credito'
          ? `ponha crédito na conta da empresa na ${p} e toque em "Tentar de novo agora", em Contas conectadas › Chave de IA da empresa. Ou troque a chave.`
          : `crie uma chave nova na ${p} e troque em Contas conectadas › Chave de IA da empresa.`;
      const reserva = e.reserva
        ? 'O que aconteceu com o texto: ele segue pela chave do Liame, dentro da franquia do plano, porque você ligou "Usar a do Liame se a minha cair".'
        : 'O que não aconteceu: nada passou para a chave do Liame. Você deixou essa reserva desligada.';
      return {
        subject: `A chave de IA da ${e.empresa} na ${p} caiu`,
        text: `${e.nome}, em ${e.quando} a ${p} respondeu que ${porque}.\n\nO que parou: o texto da IA que vai pela sua chave. As telas, os números e as aprovações seguem funcionando.\n\n${reserva}\n\nComo resolver: ${resolver}\n\n${rodape}`,
      };
    }
    case 'voltou':
      return {
        subject: `A chave de IA da ${e.empresa} na ${p} voltou`,
        text: `${e.nome}, em ${e.quando} a chave de IA da ${e.empresa} na ${p} passou na conferência de novo. O texto da IA volta a ir por ela.\n\n${rodape}`,
      };
    case 'teto_70':
      return {
        subject: `A chave de IA da ${e.empresa} chegou a 70% do teto do mês`,
        text: `${e.nome}, o uso da IA pela chave da ${e.empresa} na ${p} chegou a 70% do teto próprio de ${e.teto} neste mês (estimado pela tabela de preços do Liame; a fatura é da ${p}).\n\nA partir de 80%, o Liame usa o modelo econômico da tarefa; em 100%, o texto pela sua chave para até o mês virar ou o teto subir. Para mudar o teto: Contas conectadas › Chave de IA da empresa › Mudar o teto.\n\n${rodape}`,
      };
    case 'teto_100':
      return {
        subject: `A chave de IA da ${e.empresa} chegou ao teto do mês`,
        text: `${e.nome}, o uso da IA pela chave da ${e.empresa} na ${p} chegou ao teto próprio de ${e.teto} neste mês (estimado pela tabela de preços do Liame).\n\nO que parou: o texto da IA pela sua chave, até o mês virar ou o teto subir. Nada passou para a chave do Liame.\n\nPara mudar o teto: Contas conectadas › Chave de IA da empresa › Mudar o teto.\n\n${rodape}`,
      };
  }
}
