# Changelog

## [1.2.0](https://github.com/guialmm/repsquad/compare/mobile-v1.1.0...mobile-v1.2.0) (2026-12-13)


### Features

* **api:** compartilha rotina por código e permite copiar a de outra pessoa ([#240](https://github.com/guialmm/repsquad/issues/240)) ([036fad6](https://github.com/guialmm/repsquad/commit/036fad6d6365bca8a2192be83a603c38dbbafa19))
* **mobile:** adiciona boas-vindas e configuração inicial ([#233](https://github.com/guialmm/repsquad/issues/233)) ([b0e15d9](https://github.com/guialmm/repsquad/commit/b0e15d9a9f314a68e0c83816f24e4dc69055a460))
* **mobile:** adiciona microinteracoes no treino ([#231](https://github.com/guialmm/repsquad/issues/231)) ([15d79fd](https://github.com/guialmm/repsquad/commit/15d79fd7a04e3cd7c667063d4326cab116642e7b))

## [1.1.0](https://github.com/guialmm/repsquad/compare/mobile-v1.0.0...mobile-v1.1.0) (2026-12-10)


### Features

* **mobile:** resume cada rotina da aba Treino em uma linha ([#226](https://github.com/guialmm/repsquad/issues/226)) ([2e32301](https://github.com/guialmm/repsquad/commit/2e32301293dc140c50528c44bc6998cc81f69c46))


### Bug Fixes

* **mobile:** leva a série em foco para o topo quando o teclado abre ([#227](https://github.com/guialmm/repsquad/issues/227)) ([6ff0840](https://github.com/guialmm/repsquad/commit/6ff084053ff6134d026cf188dddb242cee33120f))

## [1.0.0](https://github.com/guialmm/repsquad/compare/mobile-v1.0.0...mobile-v1.0.0) (2026-12-09)


### Features

* **api:** adiciona recuperação de senha por e-mail ([#143](https://github.com/guialmm/repsquad/issues/143)) ([175dcd1](https://github.com/guialmm/repsquad/commit/175dcd176fb11b99ee92dc3fd9fd8064843c0dfc))
* **api:** apaga treino do histórico e recalcula os recordes ([#175](https://github.com/guialmm/repsquad/issues/175)) ([7ed0c55](https://github.com/guialmm/repsquad/commit/7ed0c5592d21cfc6d8f5c4d24001971a0ff9d0c3))
* **api:** API pronta para o Render (Blueprint, trava do banco e versão no /health) ([#103](https://github.com/guialmm/repsquad/issues/103)) ([b3c8a99](https://github.com/guialmm/repsquad/commit/b3c8a99c428f40f935db09cab65bd5d1746d0bf0))
* **api:** autenticação com e-mail e senha (JWT) ([#86](https://github.com/guialmm/repsquad/issues/86)) ([4f81ab6](https://github.com/guialmm/repsquad/commit/4f81ab6db9dfbe2bb4ff555656b56149c3a9636f))
* **api:** busca e filtro de exercícios com paginação ([#80](https://github.com/guialmm/repsquad/issues/80)) ([9c9e487](https://github.com/guialmm/repsquad/commit/9c9e487900b96f6f0ae7dc7d97df89f51419128e))
* **api:** cadastra exercícios personalizados ([#92](https://github.com/guialmm/repsquad/issues/92)) ([117ec32](https://github.com/guialmm/repsquad/commit/117ec32e2a2e2b03474be339ffc7bac0e8e80c58))
* **api:** cria, entra, lista e sai de grupos do modo turma ([#131](https://github.com/guialmm/repsquad/issues/131)) ([5ac5345](https://github.com/guialmm/repsquad/commit/5ac5345089aeb22bc758f6ef7d8f91070a1e5b16))
* **api:** define o contrato de finalizar treino ([#121](https://github.com/guialmm/repsquad/issues/121)) ([4f12983](https://github.com/guialmm/repsquad/commit/4f1298316cb1764333be91119c9e026fd9b9ad9b)), closes [#11](https://github.com/guialmm/repsquad/issues/11)
* **api:** disponibiliza o histórico de treinos ([#167](https://github.com/guialmm/repsquad/issues/167)) ([89a4213](https://github.com/guialmm/repsquad/commit/89a4213a877dbf31639dc545c5a4cd845dd4d7ee))
* **api:** edita treino do histórico e recalcula os recordes ([#177](https://github.com/guialmm/repsquad/issues/177)) ([2d8cd7d](https://github.com/guialmm/repsquad/commit/2d8cd7d0e306cfdcedf94ebc8da448e8d313ad95))
* **api:** exporta dados da conta autenticada ([#173](https://github.com/guialmm/repsquad/issues/173)) ([a7b3671](https://github.com/guialmm/repsquad/commit/a7b3671875eec2ed5ee2924c6a0b97a332894f46))
* **api:** grava os recordes ao finalizar o treino e devolve o treino salvo no reenvio ([#147](https://github.com/guialmm/repsquad/issues/147)) ([6b55c2b](https://github.com/guialmm/repsquad/commit/6b55c2ba357fc52103ceb6008b4ff1acddf68c38))
* **api:** implementa CRUD de pastas de rotinas ([#90](https://github.com/guialmm/repsquad/issues/90)) ([fafd1be](https://github.com/guialmm/repsquad/commit/fafd1be75588fe8bf87a87fd5001004891bc4d18))
* **api:** implementa CRUD de rotinas e supersets ([#91](https://github.com/guialmm/repsquad/issues/91)) ([16cb193](https://github.com/guialmm/repsquad/commit/16cb193224a375a000a2bcbb3657c06fa3d26b8a))
* **api:** importa ficha por texto (POST /routines/import) ([#105](https://github.com/guialmm/repsquad/issues/105)) ([fe0dea4](https://github.com/guialmm/repsquad/commit/fe0dea48103f70f9ea7fb97db84c300facd2a399)), closes [#18](https://github.com/guialmm/repsquad/issues/18)
* **api:** inclui nomes de exercícios na exportação ([#174](https://github.com/guialmm/repsquad/issues/174)) ([a0e1418](https://github.com/guialmm/repsquad/commit/a0e14180b3bdd8cfeda13622b7d72644a68d808c))
* **api:** lê e muda as preferências do usuário (GET e PATCH /me/preferences) ([#151](https://github.com/guialmm/repsquad/issues/151)) ([64d3f05](https://github.com/guialmm/repsquad/commit/64d3f0562c59362994b3580c6cb770368bca9e18))
* **api:** limita tentativas de login por email e IP ([#100](https://github.com/guialmm/repsquad/issues/100)) ([ed8bbe3](https://github.com/guialmm/repsquad/commit/ed8bbe30424d4074ffaebf362759b5398a4053f2))
* **api:** lista e copia rotinas prontas (GET /routine-templates) ([#112](https://github.com/guialmm/repsquad/issues/112)) ([bae3bb6](https://github.com/guialmm/repsquad/commit/bae3bb65c63f4ad512e0f0462a4f7cb57a9efca2)), closes [#68](https://github.com/guialmm/repsquad/issues/68)
* **api:** lista os filtros da biblioteca de exercícios ([#79](https://github.com/guialmm/repsquad/issues/79)) ([327059f](https://github.com/guialmm/repsquad/commit/327059f374e518a838f69c31bf66444728ebceb4))
* **api:** mostra a meta semanal e a sequência do grupo ([#136](https://github.com/guialmm/repsquad/issues/136)) ([3ebf594](https://github.com/guialmm/repsquad/commit/3ebf5944fdee168d878ac1e6a97196971a128681))
* **api:** mostra séries por grupo muscular na semana (GET /stats/weekly-sets) ([#127](https://github.com/guialmm/repsquad/issues/127)) ([649e968](https://github.com/guialmm/repsquad/commit/649e9686a1c7d0c3503a6eff2eb3fd738420f607)), closes [#17](https://github.com/guialmm/repsquad/issues/17)
* **api:** permite excluir a conta definitivamente ([#194](https://github.com/guialmm/repsquad/issues/194)) ([1170ac9](https://github.com/guialmm/repsquad/commit/1170ac91a9d5ff9e33bc724a47683c38f4e28ee2))
* **api:** responde 426 quando o app está abaixo da versão mínima ([#142](https://github.com/guialmm/repsquad/issues/142)) ([39ed66c](https://github.com/guialmm/repsquad/commit/39ed66c43d9b81879259ecf6599861dbf11c75e4))
* **api:** troca um token ainda válido por um novo (POST /auth/refresh) ([#207](https://github.com/guialmm/repsquad/issues/207)) ([b28912d](https://github.com/guialmm/repsquad/commit/b28912de9ed79aa6ac5b5a9c019613cf08978664))
* **mobile:** adiciona cronômetro de descanso no treino ao vivo ([#161](https://github.com/guialmm/repsquad/issues/161)) ([55dbd02](https://github.com/guialmm/repsquad/commit/55dbd02c26f83feccdd6bc405fcdab00eec6d400))
* **mobile:** adiciona desbloqueio por biometria ([#216](https://github.com/guialmm/repsquad/issues/216)) ([9998cac](https://github.com/guialmm/repsquad/commit/9998cac448e498715f42a5cf6cf91d3fbb6ecd00))
* **mobile:** adiciona editor de rotinas e séries ([#145](https://github.com/guialmm/repsquad/issues/145)) ([ef243b5](https://github.com/guialmm/repsquad/commit/ef243b5d1fbebba2fc106a985a0673cb453b9832))
* **mobile:** adiciona início de treino vazio ou por rotina ([#154](https://github.com/guialmm/repsquad/issues/154)) ([4a442c0](https://github.com/guialmm/repsquad/commit/4a442c01ec01c558b40ff69caca29c72714d8537))
* **mobile:** adiciona navegacao por abas e tema base ([#26](https://github.com/guialmm/repsquad/issues/26)) ([d188655](https://github.com/guialmm/repsquad/commit/d188655e4f4f80f7fc5cc5ff3d9a395f44de9dc4))
* **mobile:** adiciona telas de login, cadastro e sessao ([#36](https://github.com/guialmm/repsquad/issues/36)) ([b2cba7a](https://github.com/guialmm/repsquad/commit/b2cba7a3f2631a140f592caaba76611162c18dbb))
* **mobile:** aplica o layout xerocado à biblioteca ([#115](https://github.com/guialmm/repsquad/issues/115)) ([bf933d2](https://github.com/guialmm/repsquad/commit/bf933d2e96c208ac5038b60ae8707b8be5d558cb)), closes [#45](https://github.com/guialmm/repsquad/issues/45)
* **mobile:** aplica o layout xerocado à navegação ([#113](https://github.com/guialmm/repsquad/issues/113)) ([4ba4d8b](https://github.com/guialmm/repsquad/commit/4ba4d8b80477b2aab64736a242e43059b2e0ce7a)), closes [#45](https://github.com/guialmm/repsquad/issues/45)
* **mobile:** aplica o layout xerocado ao histórico ([#116](https://github.com/guialmm/repsquad/issues/116)) ([31fadeb](https://github.com/guialmm/repsquad/commit/31fadeb7897c0ab0a1a54b9ef3e6365e7b837784)), closes [#45](https://github.com/guialmm/repsquad/issues/45)
* **mobile:** aplica o layout xerocado às telas de conta ([#114](https://github.com/guialmm/repsquad/issues/114)) ([a87d426](https://github.com/guialmm/repsquad/commit/a87d426bc936790c88d6668020858a5e6705d938)), closes [#45](https://github.com/guialmm/repsquad/issues/45)
* **mobile:** avisa quando a API está acordando ([#218](https://github.com/guialmm/repsquad/issues/218)) ([fe21070](https://github.com/guialmm/repsquad/commit/fe21070b50d6786f3ea5f52f631c861e41d0eb2e))
* **mobile:** biblioteca de exercícios e histórico ([#41](https://github.com/guialmm/repsquad/issues/41)) ([638038d](https://github.com/guialmm/repsquad/commit/638038decb93f32351efd7f9d62c26035bd0d54d))
* **mobile:** cadastra exercícios personalizados na API ([#119](https://github.com/guialmm/repsquad/issues/119)) ([44f866f](https://github.com/guialmm/repsquad/commit/44f866f3c87bbb48bd7cacdd10bf3747578ea23b))
* **mobile:** consulta a biblioteca de exercícios na API ([#118](https://github.com/guialmm/repsquad/issues/118)) ([cfdc86e](https://github.com/guialmm/repsquad/commit/cfdc86e2eb17b91ebf26b5c588c471175c4b49d2))
* **mobile:** cria a fila de envio dos treinos finalizados ([#124](https://github.com/guialmm/repsquad/issues/124)) ([4a2f818](https://github.com/guialmm/repsquad/commit/4a2f8183f654c016e629521695a1aac39cbbb1c2)), closes [#13](https://github.com/guialmm/repsquad/issues/13)
* **mobile:** cria e entra em grupos do modo turma ([#153](https://github.com/guialmm/repsquad/issues/153)) ([c6e2279](https://github.com/guialmm/repsquad/commit/c6e2279b6cc73fa76ec5075f6b66b6313b4ab5d9))
* **mobile:** define a identidade visual do RepSquad ([#76](https://github.com/guialmm/repsquad/issues/76)) ([f6a731a](https://github.com/guialmm/repsquad/commit/f6a731a1b98aff4d844a745d5952972fc54f4494))
* **mobile:** disponibiliza fichas e rotinas no app ([#146](https://github.com/guialmm/repsquad/issues/146)) ([d155daa](https://github.com/guialmm/repsquad/commit/d155daa00cb297046edde374db389ba272a79cb7))
* **mobile:** edita e marca séries no treino ao vivo ([#159](https://github.com/guialmm/repsquad/issues/159)) ([0552a09](https://github.com/guialmm/repsquad/commit/0552a09e023fe725ee14d80db7fda81968fd5999))
* **mobile:** envia erros de JavaScript ao Sentry sem dados pessoais ([#137](https://github.com/guialmm/repsquad/issues/137)) ([de6a3e6](https://github.com/guialmm/repsquad/commit/de6a3e6396f6cc1560770578221f5ce6484c7e2d))
* **mobile:** esqueleto Expo com tela de status da API e tipos gerados do OpenAPI ([7c9ca1d](https://github.com/guialmm/repsquad/commit/7c9ca1d710e817f0326d1fd51cc805175c457c80))
* **mobile:** exibe treinos reais no histórico ([#168](https://github.com/guialmm/repsquad/issues/168)) ([cde5b25](https://github.com/guialmm/repsquad/commit/cde5b255f3ebf7f3376b2d4694a060199047e65e))
* **mobile:** Fichas, Histórico, Exercícios e Perfil no novo visual ([#180](https://github.com/guialmm/repsquad/issues/180)) ([01551a3](https://github.com/guialmm/repsquad/commit/01551a3440f1e69f0fabaa6abbf73c646b620563))
* **mobile:** finaliza o treino com as séries concluídas ([#163](https://github.com/guialmm/repsquad/issues/163)) ([9f34820](https://github.com/guialmm/repsquad/commit/9f3482019980ad82078255b6fdb27ff3ebe1ccc1))
* **mobile:** grava o rascunho do treino e a fila de envio no celular ([#125](https://github.com/guialmm/repsquad/issues/125)) ([8d68b19](https://github.com/guialmm/repsquad/commit/8d68b19bcced2f326f3cfb8f7172454e58f65d99)), closes [#13](https://github.com/guialmm/repsquad/issues/13)
* **mobile:** guarda a biblioteca e as rotinas no celular para treinar sem internet ([#135](https://github.com/guialmm/repsquad/issues/135)) ([590f624](https://github.com/guialmm/repsquad/commit/590f624e94b2d4731256373340f9b2670a476320)), closes [#13](https://github.com/guialmm/repsquad/issues/13)
* **mobile:** importa ficha por texto com revisão antes de salvar ([#158](https://github.com/guialmm/repsquad/issues/158)) ([ce8d52a](https://github.com/guialmm/repsquad/commit/ce8d52a631dc33ccb28b4d5a375f50b1f9502765))
* **mobile:** integra login e sessão à API ([#94](https://github.com/guialmm/repsquad/issues/94)) ([52d765f](https://github.com/guialmm/repsquad/commit/52d765f1e70f4408250cb47d93819c99d776e8a4))
* **mobile:** manda a versão do app em todo pedido à API ([#184](https://github.com/guialmm/repsquad/issues/184)) ([1549bc9](https://github.com/guialmm/repsquad/commit/1549bc954ae5835e4b8513a0c7bf22fc3895dd61))
* **mobile:** mostra a evolução e os recordes dos exercícios ([#169](https://github.com/guialmm/repsquad/issues/169)) ([5373c57](https://github.com/guialmm/repsquad/commit/5373c57f41d11dd13516febba95bdb1aec1c7eb0))
* **mobile:** mostra as séries por grupo muscular de cada semana ([#157](https://github.com/guialmm/repsquad/issues/157)) ([6c557b6](https://github.com/guialmm/repsquad/commit/6c557b6bd67901e49300b5e2366c747ab974e53b))
* **mobile:** mostra o grupo do modo turma com meta da semana, sequência e convite ([#155](https://github.com/guialmm/repsquad/issues/155)) ([40fac31](https://github.com/guialmm/repsquad/commit/40fac31a5c7fdb2ec7ebdc9c6d244e5c0bcf4c2f))
* **mobile:** mostra o ranking do grupo por exercício no modo turma ([#156](https://github.com/guialmm/repsquad/issues/156)) ([95cdc5d](https://github.com/guialmm/repsquad/commit/95cdc5d9a6533d54e2b29096e0d99b20d3432266))
* **mobile:** mostra o resumo e os recordes do treino ([#195](https://github.com/guialmm/repsquad/issues/195)) ([dcec001](https://github.com/guialmm/repsquad/commit/dcec0018a1e8c56aa9a8b1e5b458588caaed2d7c)), closes [#16](https://github.com/guialmm/repsquad/issues/16)
* **mobile:** nova identidade visual "Anilha" com fonte Inter e ícone novo ([#178](https://github.com/guialmm/repsquad/issues/178)) ([17e35f0](https://github.com/guialmm/repsquad/commit/17e35f03047d6c2d9f75038cb5b7b88fcfc267ab))
* **mobile:** oferece atualizar a rotina após o treino ([#196](https://github.com/guialmm/repsquad/issues/196)) ([f26d077](https://github.com/guialmm/repsquad/commit/f26d07752ab53d3c1f1fe84c01739739c89984db)), closes [#16](https://github.com/guialmm/repsquad/issues/16)
* **mobile:** organiza os exercícios durante o treino ([#162](https://github.com/guialmm/repsquad/issues/162)) ([31a588b](https://github.com/guialmm/repsquad/commit/31a588bb20fde760dc3345c49caa6e076807047d))
* **mobile:** preferências de unidade de carga e descanso padrão ([#172](https://github.com/guialmm/repsquad/issues/172)) ([b48f640](https://github.com/guialmm/repsquad/commit/b48f640d631e0a25cabddc382e993d6478853eb3)), closes [#66](https://github.com/guialmm/repsquad/issues/66)
* **mobile:** prepara API e rascunho de fichas e rotinas ([#144](https://github.com/guialmm/repsquad/issues/144)) ([11b95c5](https://github.com/guialmm/repsquad/commit/11b95c5fb040d8b1f1422af23c5d7bcdc5cfa681))
* **mobile:** prepara cliente de autenticação ([#93](https://github.com/guialmm/repsquad/issues/93)) ([79e01bc](https://github.com/guialmm/repsquad/commit/79e01bcc310e5b6aae0431581640053149926b9a)), closes [#5](https://github.com/guialmm/repsquad/issues/5)
* **mobile:** prepara consultas da biblioteca de exercícios ([#117](https://github.com/guialmm/repsquad/issues/117)) ([ebb772d](https://github.com/guialmm/repsquad/commit/ebb772d5937198bc896b32eeecd418e050983026))
* **mobile:** redesenha cartao do historico ([#78](https://github.com/guialmm/repsquad/issues/78)) ([36139cc](https://github.com/guialmm/repsquad/commit/36139cc1bc83bd8167cbe30d77d7056f3e51c6d1))
* **mobile:** reenvia a fila de treinos quando a internet volta ([#132](https://github.com/guialmm/repsquad/issues/132)) ([8066d6f](https://github.com/guialmm/repsquad/commit/8066d6f649e05a05a3902c34b527ea5d4f4a2ac2)), closes [#13](https://github.com/guialmm/repsquad/issues/13)
* **mobile:** renova o login ao abrir o app quando falta pouco para vencer ([#208](https://github.com/guialmm/repsquad/issues/208)) ([5b5d01b](https://github.com/guialmm/repsquad/commit/5b5d01b25f4c71f9a323b1457eba45f6f41c74f8))
* **mobile:** treino ao vivo com tabela de séries e barra de descanso ([#179](https://github.com/guialmm/repsquad/issues/179)) ([e368b93](https://github.com/guialmm/repsquad/commit/e368b93464728d96be194f58d2cb881ee91cc5f7))
* **mobile:** usa a tabela do treino no editor de rotina ([#221](https://github.com/guialmm/repsquad/issues/221)) ([fa187be](https://github.com/guialmm/repsquad/commit/fa187be485a79c2cf347371a6fa14015c165f789)), closes [#199](https://github.com/guialmm/repsquad/issues/199)
* **treinos:** preenche séries com os valores do treino anterior ([#164](https://github.com/guialmm/repsquad/issues/164)) ([2ac369f](https://github.com/guialmm/repsquad/commit/2ac369f023a666e9927e99ed60510be63bec52a4))


### Bug Fixes

* **mobile:** atualiza o anterior após sincronizar treino ([#192](https://github.com/guialmm/repsquad/issues/192)) ([ae4605e](https://github.com/guialmm/repsquad/commit/ae4605ef1e330e709564c6ab493205f8a664de78)), closes [#12](https://github.com/guialmm/repsquad/issues/12)
* **mobile:** cross-spawn 7.1.2 (alerta crítico no npm audit) ([#108](https://github.com/guialmm/repsquad/issues/108)) ([56073f6](https://github.com/guialmm/repsquad/commit/56073f6ea67957997554a838eaa77299a3567afb))
* **mobile:** mostra as rotinas sem esperar a biblioteca de exercícios ([#209](https://github.com/guialmm/repsquad/issues/209)) ([08a5f10](https://github.com/guialmm/repsquad/commit/08a5f1098c25b47294ed18b6b8860e9c8bbd89ab))
* **mobile:** mostra o número inteiro nos campos de carga, reps e RPE no Android ([#206](https://github.com/guialmm/repsquad/issues/206)) ([eafc4b7](https://github.com/guialmm/repsquad/commit/eafc4b732848cdff15eedeeb81b198d5fb790fa5))
* **mobile:** remove zeros finais da carga exibida ([#176](https://github.com/guialmm/repsquad/issues/176)) ([ed523ff](https://github.com/guialmm/repsquad/commit/ed523ffeb5f625523db550e70af35bf3c29e58d9))
