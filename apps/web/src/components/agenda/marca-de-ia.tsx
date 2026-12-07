import { Icone } from '@/components/ui/icone';
import { fraseDaMarcaDeIa, nomeDaMidiaDeIa } from './marca-de-ia-textos';

// O selo e a frase da marca de IA (PC15, parte 1; L3, L4 e D-PC-77): o mesmo desenho no item do calendário, na gaveta do
// item, na peça da semana, no post da Agenda e no pedido em Aprovações. Só aparecem quando o servidor diz a mídia de IA
// (`ai_media`); o post sem ela fica como antes.

/** O selo "Ajustado com IA" (ou "Criado com IA"). */
export function SeloDeIa({ midia }: { midia: string }) {
  return (
    <span className="st st--ia" data-ia-selo={midia}>
      <Icone nome="sparkles" pequeno />
      {nomeDaMidiaDeIa(midia)}
    </span>
  );
}

/** "Marcado como IA no Instagram", com o que acontece com o post. */
export function MarcadoComoIa({ midia, carrossel = false }: { midia: string; carrossel?: boolean }) {
  return (
    <p className="marca-de-ia" data-ia-marcado>
      <Icone nome="sparkles" pequeno />
      <span>
        <b>Marcado como IA no Instagram.</b> {fraseDaMarcaDeIa({ midia, carrossel })}
      </span>
    </p>
  );
}
