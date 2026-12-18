import { ArrowLeft, Download } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
    HOSTNAME_MAX_LENGTH,
    ORGANIZATION_HOSTNAME_EXAMPLES,
    ORGANIZATION_HOSTNAME_PATTERN,
} from "@/lib/computer-hostname";

import { HostnameChecker } from "./_components/hostname-checker";

function Step({
    number,
    title,
    optional,
    children,
}: {
    number: number;
    title: string;
    optional?: string;
    children: ReactNode;
}) {
    return (
        <section
            aria-labelledby={`passo-${number}`}
            className="rounded-xl border border-border bg-card p-4 space-y-2.5"
        >
            <h2
                id={`passo-${number}`}
                className="flex items-center gap-2 text-sm font-bold"
            >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                    {number}
                </span>
                {title}
                {optional && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                        ({optional})
                    </span>
                )}
            </h2>
            <div className="space-y-2 text-sm text-foreground/90 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
                {children}
            </div>
        </section>
    );
}

function Problem({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="space-y-1">
            <h3 className="text-xs font-bold">{title}</h3>
            <div className="text-xs text-foreground/90 space-y-1 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_ul]:list-disc [&_ul]:pl-5">
                {children}
            </div>
        </div>
    );
}

export default function ComputerCollectionHelpPage() {
    return (
        <div className="max-w-3xl mx-auto space-y-5 pb-12 px-4 sm:px-6">
            <div className="flex items-center gap-3">
                <Button
                    variant="outline"
                    size="icon"
                    asChild
                    className="h-9 w-9 rounded-lg"
                >
                    <Link href="/assets/computers/add" aria-label="Voltar">
                        <ArrowLeft size={16} />
                    </Link>
                </Button>
                <div>
                    <h1 className="text-lg font-bold leading-tight">
                        Coleta de computador
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        Passo a passo para cadastrar um computador com os dados
                        lidos dele mesmo. Não precisa de administrador, exceto
                        para trocar o nome (passo 1).
                    </p>
                </div>
            </div>

            <Step
                number={1}
                title="Conferir o nome do computador"
                optional="opcional, recomendado"
            >
                <p>
                    O nome (hostname) vem da coleta e vai para o cadastro. Se o
                    nome atual é o de fábrica (algo como{" "}
                    <code>DESKTOP-AB12CD3</code>), troque antes de coletar.
                </p>
                <p className="font-semibold">Regras do nome:</p>
                <ul>
                    <li>até {HOSTNAME_MAX_LENGTH} caracteres;</li>
                    <li>só letras (sem acento), números e hífen (-);</li>
                    <li>sem espaço, e sem hífen no começo ou no fim;</li>
                    <li>não pode ser só números.</li>
                </ul>
                {ORGANIZATION_HOSTNAME_PATTERN ? (
                    <div>
                        <p>
                            Padrão de nomes da organização:{" "}
                            <code>{ORGANIZATION_HOSTNAME_PATTERN}</code>, em
                            maiúsculas e com um hífen entre o setor e a
                            identificação (por exemplo, a pessoa ou o local).
                        </p>
                        <p>
                            Exemplos:{" "}
                            {ORGANIZATION_HOSTNAME_EXAMPLES.map((ex, i) => (
                                <span key={ex}>
                                    {i > 0 && ", "}
                                    <code>{ex}</code>
                                </span>
                            ))}
                            .
                        </p>
                    </div>
                ) : (
                    <p className="rounded-md border border-dashed border-border px-2 py-1.5 text-xs text-muted-foreground">
                        Padrão de nomes da organização: ainda não definido.
                        Enquanto isso, siga as regras acima e combine o nome com
                        o seu responsável.
                    </p>
                )}
                <HostnameChecker />
                <p className="font-semibold">Como trocar:</p>
                <ul>
                    <li>
                        <strong>Pelas Configurações:</strong> Configurações &gt;
                        Sistema &gt; Sobre &gt; Renomear este PC.
                    </li>
                    <li>
                        <strong>Pelo PowerShell:</strong> clique com o botão
                        direito no menu Iniciar, escolha{" "}
                        <em>Windows PowerShell (Administrador)</em> (ou{" "}
                        <em>Terminal (Administrador)</em>) e rode o comando
                        mostrado acima, com o nome novo. O computador reinicia
                        sozinho.
                    </li>
                </ul>
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300">
                    <strong>Reinicie antes de coletar.</strong> Sem reiniciar, o
                    Windows ainda informa o nome antigo e a coleta sai com ele.
                    Se o computador faz parte de um domínio, peça a troca ao TI.
                </p>
            </Step>

            <Step number={2} title="Baixar os dois arquivos">
                <p>
                    Baixe os dois e salve <strong>na mesma pasta</strong> (por
                    exemplo, na Área de Trabalho do computador a cadastrar). Não
                    rode de dentro de um ZIP.
                </p>
                <div className="flex flex-wrap gap-2">
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                    >
                        <a href="/scripts/coletar.cmd" download>
                            <Download size={13} /> coletar.cmd
                        </a>
                    </Button>
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                    >
                        <a href="/scripts/coleta-netmanager.ps1" download>
                            <Download size={13} /> coleta-netmanager.ps1
                        </a>
                    </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                    O script só lê dados do computador (nome, processador,
                    memória, sistema, discos, IP e MAC). Não instala nada, não
                    acessa a internet e não altera o computador.
                </p>
            </Step>

            <Step number={3} title="Executar a coleta">
                <ol>
                    <li>
                        Dê <strong>dois cliques</strong> em{" "}
                        <code>coletar.cmd</code>. Uma janela azul ou preta abre
                        e mostra um resumo.
                    </li>
                    <li>
                        Confira na tela: o nome, a memória, o sistema, os discos
                        e o IP/MAC da placa em uso.
                    </li>
                    <li>
                        No fim, o resultado já fica <strong>copiado</strong> e
                        também salvo no arquivo <code>coleta-NOME.json</code>,
                        na mesma pasta. Pode fechar a janela.
                    </li>
                </ol>
            </Step>

            <Step number={4} title="Importar no NetManager">
                <ol>
                    <li>
                        Abra <strong>Novo Computador</strong> e clique em{" "}
                        <strong>Importar coleta</strong>.
                    </li>
                    <li>
                        Cole o resultado (Ctrl+V) ou escolha o arquivo{" "}
                        <code>coleta-NOME.json</code>.
                    </li>
                    <li>
                        Clique em <strong>Conferir coleta</strong>. Leia o
                        resumo e os avisos; se houver mais de uma placa de rede,
                        escolha a do cabo ou Wi-Fi em uso.
                    </li>
                    <li>
                        Clique em <strong>Preencher formulário</strong>. Os
                        campos preenchidos ficam em verde.
                    </li>
                    <li>
                        Escolha o <strong>departamento e o local</strong> (a
                        coleta não traz esses dados), confira tudo e clique em{" "}
                        <strong>Salvar Computador</strong>. Nada é salvo antes
                        disso.
                    </li>
                </ol>
            </Step>

            <section
                aria-labelledby="erros"
                className="rounded-xl border border-border bg-card p-4 space-y-3"
            >
                <h2 id="erros" className="text-sm font-bold">
                    Deu algum problema?
                </h2>

                <Problem title="O Windows bloqueou o arquivo (“Windows protegeu o computador”, “arquivo bloqueado”)">
                    <ul>
                        <li>
                            Na janela azul, clique em <em>Mais informações</em>{" "}
                            e depois em <em>Executar assim mesmo</em>.
                        </li>
                        <li>
                            Ou clique com o botão direito no arquivo &gt;{" "}
                            <em>Propriedades</em>, marque <em>Desbloquear</em>{" "}
                            (nos dois arquivos) e tente de novo.
                        </li>
                        <li>
                            Se aparecer que a execução de scripts está
                            desabilitada pelo administrador, ou o antivírus
                            bloquear, avise o TI: é uma regra do computador.
                        </li>
                    </ul>
                </Problem>

                <Problem title="“powershell não é reconhecido”">
                    <p>
                        É a versão antiga do <code>coletar.cmd</code>. Baixe o
                        arquivo de novo no passo 2 (a versão atual chama o
                        PowerShell pelo caminho completo) e confirme que os dois
                        estão na mesma pasta. Se continuar, o PowerShell pode
                        ter sido removido do computador: avise o TI.
                    </p>
                </Problem>

                <Problem title="A janela abre e fecha, ou diz que não achou o arquivo .ps1">
                    <p>
                        Os dois arquivos precisam estar na mesma pasta e fora de
                        um ZIP. Salve de novo e repita o passo 3.
                    </p>
                </Problem>

                <Problem title="“Este JSON não é uma coleta” ou “não é um JSON válido”">
                    <p>
                        Cole o texto <strong>inteiro</strong> (começa com{" "}
                        <code>{"{"}</code> e termina com <code>{"}"}</code>) ou
                        use o arquivo <code>coleta-NOME.json</code>. Se a coleta
                        foi feita por uma versão antiga do script, baixe os
                        arquivos de novo e colete outra vez.
                    </p>
                </Problem>

                <Problem title="Aviso: o IP está em uso, reservado ou fora das redes cadastradas">
                    <p>
                        O IP não é preenchido. Não force: confirme se o
                        computador já está cadastrado (busque pelo hostname) e,
                        se não estiver, escolha outro IP livre no próprio
                        formulário. IP fora das redes cadastradas deve ser
                        tratado com quem cuida da rede.
                    </p>
                </Problem>

                <Problem title="Aviso: MAC ou hostname já cadastrado">
                    <ul>
                        <li>
                            O computador provavelmente{" "}
                            <strong>já existe</strong>: procure por ele e edite
                            o cadastro em vez de criar um novo.
                        </li>
                        <li>
                            Se o aviso não diz qual é o computador, você não tem
                            permissão para vê-lo: peça a um administrador.
                        </li>
                        <li>
                            Dois computadores com o mesmo nome é problema de
                            nome: troque o hostname (passo 1) e colete de novo.
                        </li>
                    </ul>
                </Problem>

                <Problem title="Nenhuma placa de rede com IP">
                    <p>
                        O computador estava sem cabo ou sem Wi-Fi. Conecte e
                        colete de novo (o resto dos dados funciona sem rede).
                    </p>
                </Problem>

                <Problem title="Processador, sistema, memória ou disco “sem correspondência”">
                    <p>
                        O item não existe na lista do NetManager. Escolha o mais
                        próximo no formulário; o texto coletado aparece no
                        aviso. O modelo do processador e os discos extras vão
                        para as notas do computador.
                    </p>
                </Problem>
            </section>
        </div>
    );
}
