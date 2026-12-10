# Teste de usabilidade (#51)

Quem fez o app não enxerga os próprios problemas. Este roteiro serve para achar onde
as pessoas **travam, erram ou demoram** usando o RepSquad de verdade, e transformar
cada problema numa issue com a etiqueta `design`.

Não é teste de código e não tem "passou/falhou" do app: quem está sendo testado é o
**app**, nunca a pessoa. Se alguém não acha um botão, o problema é do botão.

São três partes:

1. **Uma semana de uso real** pelos quatro do time, na academia (parte A).
2. **Uma sessão observada** com uma pessoa de fora do time, sem ajuda (parte B).
3. **Triagem**: juntar as anotações e abrir as issues por gravidade (parte C).

## Antes de começar

- Instale o APK da release mais recente (`mobile-v...` em
  [Releases](https://github.com/guialmm/repsquad/releases)). No iPhone, use o Expo Go
  com o projeto do `main`. Anote no registro qual versão você usou (o número do APK,
  por exemplo `RepSquad-1.0.0.apk`, ou "Expo Go" com a data).
- Use **a sua conta de verdade**, com os seus treinos. Dados de mentira escondem
  problemas (lista curta demais, nomes que você não usaria).
- Não leia o código nem o design antes das tarefas. Use o app como um aluno usaria.
- Grave a tela se puder (Android: atalho "Gravar tela"; iPhone: Central de Controle).
  O vídeo ajuda a lembrar o que aconteceu, mas não é obrigatório.

## Tarefas

Cada tarefa diz **o que fazer**, não **onde tocar**: a graça é ver se a pessoa acha o
caminho sozinha. Quem conduz lê a tarefa em voz alta, como está escrita.

| # | Tarefa (leia assim para a pessoa) | Deu certo quando |
|---|---|---|
| 1 | "Crie uma conta e entre no app." | A pessoa está na tela inicial, logada |
| 2 | "Monte a sua ficha: um treino A com supino, puxada e agachamento, 3 séries de cada." | A rotina aparece em Fichas com os 3 exercícios |
| 3 | "O seu professor te mandou esta ficha por mensagem. Coloque ela no app." (entregue um texto, como no exemplo abaixo) | A ficha importada aparece em Fichas, com os exercícios certos |
| 4 | "Faça o treino A de hoje. Registre a carga e as repetições de cada série." | O treino aparece em Histórico com as séries |
| 5 | "Descanse 90 segundos entre as séries usando o app." | O descanso foi iniciado e a pessoa percebeu quando acabou |
| 6 | "No meio do treino, coloque um exercício que não estava na ficha." | O exercício novo foi salvo junto com o treino |
| 7 | "Ache o seu recorde no supino." | A pessoa diz a maior carga (ou o 1RM estimado) do supino |
| 8 | "Veja quanto você levantou no treino de ontem." | A pessoa abre o treino certo no Histórico e lê o volume |
| 9 | "Crie um exercício que não existe na lista, por exemplo, um aparelho da sua academia." | O exercício aparece na busca de Exercícios |
| 10 | "Passe a ver as cargas em libras e depois volte para quilos." | A unidade mudou nas telas e voltou |
| 11 | "Crie um grupo com um amigo e combine uma meta de treinos por semana." | O grupo existe e a meta aparece em "Meta da semana", na tela do grupo |
| 12 | "Sem internet (modo avião), faça um treino curto e finalize. Depois, ligue a internet." | O treino aparece no Histórico depois que a internet volta, sem duplicar |

Exemplo de texto para a tarefa 3 (pode trocar pelos exercícios da sua academia):

```
Treino B
Puxada frontal 3x12
Remada baixa 3x10
Rosca direta 3x12
Tríceps corda 3x15
```

A tarefa 12 é a mais importante para a academia: muitas têm sinal fraco. Se faltar
tempo, não pule ela.

## Parte A: uma semana de uso real (os quatro do time)

Use o app em **todos** os treinos de uma semana, no lugar do caderno ou de outro app.
No primeiro dia, faça as tarefas 1 a 12 em ordem (a 1 pode ser pulada se você já tem
conta). Nos outros dias, só treine normalmente e anote o que incomodar.

Anote **na hora**, no celular mesmo (bloco de notas), porque depois a gente esquece.
Uma linha por problema:

```
Dia | Tarefa ou tela | O que eu queria fazer | O que aconteceu | Tipo | Gravidade
```

- **Tipo:** `travou` (não consegui), `errou` (fiz a coisa errada e precisei voltar) ou
  `demorou` (consegui, mas demorei ou hesitei).
- **Gravidade:** veja a tabela da parte C. Na dúvida, chute; a triagem corrige.

Exemplos de linhas boas (descrevem o que aconteceu, não a solução):

```
Seg | Tarefa 4 | Marcar a 3ª série | Toquei no número e abriu o teclado em vez de marcar | errou | 3
Qua | Treino | Ver o descanso com a tela travada | Não vi o tempo acabar, só pelo som | demorou | 2
```

Exemplo ruim: "colocar um botão azul em cima". Anote o problema; a solução vem na issue.

No fim da semana, cada um sobe a sua lista num comentário na #51, mesmo que esteja
curta. "Não achei nada" também é resultado, mas desconfie: geralmente é falta de anotar.

## Parte B: sessão com uma pessoa de fora do time

Uma pessoa que **nunca viu o app** (amigo ou parente que treina, de preferência) faz as
tarefas 1 a 12, enquanto alguém do time observa. Leva uns 30 a 40 minutos.

Como conduzir:

1. Explique antes: "Estou testando o app, não você. Não existe resposta errada. Pense
   em voz alta: fale o que está procurando e o que espera que aconteça."
2. Leia uma tarefa de cada vez, como está escrita na tabela.
3. **Não ajude.** Não aponte, não diga "é ali em cima", não faça cara de nervoso. Se a
   pessoa perguntar, devolva: "O que você faria se eu não estivesse aqui?"
4. Se ela travar por **2 minutos** ou desistir, anote `travou`, mostre o caminho e
   siga para a próxima tarefa.
5. Anote o tempo de cada tarefa, onde ela tocou primeiro e as frases que ela disse
   ("cadê o...", "achei que isso ia...").
6. No fim, pergunte: "O que foi mais difícil?" e "Você usaria isso na academia? Por quê?"

Peça licença antes de gravar a tela ou a voz, e não publique a gravação nem o nome da
pessoa: na issue, escreva só "pessoa de fora". Use uma conta de teste criada para a
sessão (a tarefa 1 já cria, com um e-mail de teste, não o da pessoa) e, no fim, saia
dela em **Perfil → Sair da conta**. O app ainda não tem a opção de apagar a conta
pela tela.

Anote no mesmo formato da parte A, numa planilha ou papel:

```
Tarefa | Tempo | Primeiro toque | O que aconteceu | Tipo | Gravidade | Frase marcante
```

## Parte C: triagem e issues

Depois da semana e da sessão, PedroSouza347 e MarcosBertamini juntam todas as
anotações e fazem a triagem:

1. **Junte iguais:** o mesmo problema anotado por duas pessoas vira um item só. Anote
   quantas pessoas tiveram o problema; isso pesa na gravidade.
2. **Dê a gravidade** com esta escala:

   | Gravidade | Quando |
   |---|---|
   | 4: bloqueia | Não dá para completar a tarefa, ou perde dados (treino sumiu, carga errada) |
   | 3: grave | Completa, mas com erro ou com ajuda; ou aconteceu com quase todo mundo |
   | 2: atrapalha | Completa sozinho, mas demora ou hesita |
   | 1: detalhe | Texto, alinhamento, cor, algo que só incomoda |

3. **Abra uma issue por problema**, com a etiqueta `design`, nesta ordem (da gravidade
   4 para a 1). Título começando pela gravidade, por exemplo:
   `[Usabilidade 3] Tocar no número da série abre o teclado em vez de marcar`.
4. Na issue, escreva:
   - **O que aconteceu:** os passos, como foram anotados;
   - **Quem teve:** quantas pessoas (por exemplo, "3 de 5");
   - **Gravidade:** e por quê;
   - **Ideia de solução:** opcional, e marcada como ideia (quem pegar a issue decide);
   - `Refs #51`.
5. Problemas que já têm issue aberta: comente lá em vez de abrir outra.
6. Bugs (algo quebrado, não difícil de usar) também viram issue, com a etiqueta `bug`
   além da `design`.

A #51 fecha com um último PR que acrescenta abaixo o **resumo dos resultados**: quantas
pessoas participaram, quantos problemas por gravidade e a lista das issues criadas.

## Resultados

Preenchido no fim da #51.

- Participantes: (time: 4; de fora: 1)
- Período:
- Versão do app:
- Problemas por gravidade: 4: _, 3: _, 2: _, 1: _
- Issues criadas:
