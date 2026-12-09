/* =============================================================================
   Texte de l'onglet « Modèle », en LaTeX rendu par KaTeX.
   Écrit avec String.raw : les antislashs (\frac, \sum…) sont pris tels quels.
   Délimiteurs : \( … \) dans le texte, \[ … \] centré.
   Macros (définies dans app.js) : \A = 𝒜, \T = 𝒯, \indic = 𝟏, \argmax.
   ============================================================================= */
"use strict";

/* Figure : dynamique d'un agent, λ = 1, σ = 3, servi aux instants 1 et 4 (comme dans la thèse). */
const FIG_DYN = (servi, legend) => String.raw`
<figure class="fig">
<svg viewBox="0 0 540 250" role="img" aria-label="${legend}">
  <defs>
    <marker id="ar-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--minus)"/></marker>
    <marker id="ar-p" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--a2)"/></marker>
  </defs>
  <g class="grid">
    <line x1="60" y1="190" x2="500" y2="190"/><line x1="60" y1="140" x2="500" y2="140"/><line x1="60" y1="90" x2="500" y2="90"/><line x1="60" y1="40" x2="500" y2="40"/>
  </g>
  <g class="axis"><line x1="60" y1="190" x2="505" y2="190"/><line x1="60" y1="190" x2="60" y2="22"/></g>
  <g class="tick">
    <text x="50" y="194">0</text><text x="50" y="144">1</text><text x="50" y="94">2</text><text x="50" y="44">3</text>
    <text x="60" y="210" class="c">0</text><text x="145" y="210" class="c">1</text><text x="230" y="210" class="c">2</text>
    <text x="315" y="210" class="c">3</text><text x="400" y="210" class="c">4</text><text x="485" y="210" class="c">5</text>
    <text x="512" y="194" class="var">t</text><text x="66" y="18" class="var">u<tspan dy="4" font-size="10">i</tspan><tspan dy="-4">(t)</tspan></text>
  </g>
  <rect x="145" y="222" width="85" height="18" rx="4" class="band"/><text x="187.5" y="235" class="c bandtxt">${servi}</text>
  <rect x="400" y="222" width="85" height="18" rx="4" class="band"/><text x="442.5" y="235" class="c bandtxt">${servi}</text>
  <line x1="145" y1="90" x2="230" y2="40" class="ghost"/><circle cx="230" cy="40" r="3" class="ghostdot"/>
  <line x1="400" y1="90" x2="485" y2="40" class="ghost"/><circle cx="485" cy="40" r="3" class="ghostdot"/>
  <line x1="230" y1="44" x2="230" y2="184" class="down" marker-end="url(#ar-m)"/>
  <line x1="485" y1="44" x2="485" y2="184" class="down" marker-end="url(#ar-m)"/>
  <text x="222" y="118" class="lab minus" text-anchor="end">−σ<tspan dy="4" font-size="10">i</tspan></text>
  <text x="493" y="118" class="lab minus">−σ<tspan dy="4" font-size="10">i</tspan></text>
  <line x1="315" y1="188" x2="315" y2="146" class="up" marker-end="url(#ar-p)"/>
  <text x="323" y="172" class="lab plus">+λ<tspan dy="4" font-size="10">i</tspan></text>
  <polyline points="60,140 145,90 230,190 315,140 400,90 485,190" class="traj"/>
  <g class="pts"><circle cx="60" cy="140" r="3.5"/><circle cx="145" cy="90" r="3.5"/><circle cx="230" cy="190" r="3.5"/><circle cx="315" cy="140" r="3.5"/><circle cx="400" cy="90" r="3.5"/><circle cx="485" cy="190" r="3.5"/></g>
</svg>
<figcaption>${legend}</figcaption>
</figure>`;

/* Barre des régimes, avec le X du scénario courant (placé par app.js). */
const REGBAR = (a, e, f, here) => String.raw`
<div class="regbar" aria-hidden="true">
  <div class="zone ab"><b>${a}</b><span>\(X < 1\)</span></div>
  <div class="zone fa"><b>${f}</b><span>\(X > 1\)</span></div>
  <div class="eqmark"><i></i><b>${e}</b><span>\(X = 1\)</span></div>
  <div class="here" id="regmark"><i></i><span id="regmarklab">${here}</span></div>
</div>`;

const MODEL_TEXT = {
fr: String.raw`
<section class="prose">
<p class="lead">Un ensemble \(\A = \{1, \dots, n\}\) d'agents <b>partagent une même ressource</b>. À chaque instant \(t \in \T = \{t \in \mathbb{N} : t < T\}\), la ressource est allouée à <b>exactement un</b> agent.</p>

<h3>Agents et politique</h3>
<div class="box def"><span class="tag">Définition — politique de service</span>
Une politique de service est une application \(s : \T \to \A\) ; \(s(t)\) est l'agent servi à l'instant \(t\).</div>
<div class="box def"><span class="tag">Définition — fonction de choix</span>
Une fonction de choix est une application \(\chi : \mathcal{P}(\A) \setminus \{\emptyset\} \to \A\) telle que \(\chi(S) \in S\) pour tout \(S\). Elle départage les ex æquo.</div>

<h3>Dynamique</h3>
<p>Chaque agent \(i\) a un <b>état</b> \(u_i(t) \in \mathbb{N}\) (sa frustration) et deux paramètres entiers : un <b>pas d'arrivée</b> \(\lambda_i \geq 1\) et une <b>capacité de service</b> \(\sigma_i > \lambda_i\). L'état initial \(u(0)\) est donné.</p>
<div class="box def"><span class="tag">Définition — dynamique</span>
\[
u_i(t+1) =
\begin{cases}
  \max\bigl(0,\; u_i(t) + \lambda_i - \sigma_i\bigr) & \text{si } s(t) = i, \\[4pt]
  u_i(t) + \lambda_i & \text{sinon.}
\end{cases}
\]</div>
${FIG_DYN("servi", "Un agent avec λ = 1 et σ = 3 (x = 1/3), servi aux instants 1 et 4. À chaque instant l'état reçoit λ, y compris quand l'agent est servi (pointillés) ; le service retire alors σ. Sur 3 instants, les trois arrivées sont exactement compensées par un service.")}
<div class="box rem"><span class="tag">Remarque</span>
La condition \(\sigma_i > \lambda_i\) assure qu'être servi fait diminuer strictement un état positif.</div>

<h3>Besoin et charge</h3>
<div class="box def"><span class="tag">Définition — besoin, charge, régimes</span>
\[
x_i = \frac{\lambda_i}{\sigma_i} \in \,]0, 1[\,,
\qquad
X = \sum_{i \in \A} x_i .
\]
On parle d'<b>abondance</b> si \(X < 1\), d'<b>équilibre</b> si \(X = 1\) et de <b>famine</b> si \(X > 1\).</div>
${REGBAR("abondance", "équilibre", "famine", "scénario courant")}

<h3>Politique étudiée</h3>
<div class="box key">
\[
s(t) = \chi\Bigl(\,\argmax\limits_{i \in \A} \frac{u_i(t)}{\lambda_i}\Bigr)
\]
<p class="c">On sert l'agent dont l'<b>état normalisé</b> \(u_i / \lambda_i\) est le plus grand ; \(\chi\) tranche les égalités.</p></div>
<p>Pour comparer, le menu Politique propose aussi deux variantes de la même forme, qui normalisent autrement : \(\argmax_i u_i(t)/\sigma_i\), et \(\argmax_i u_i(t)\), le plus frustré sans normalisation. Les deux comparaisons se font aussi en entiers ; une période de puissance multiplie tous les \(\sigma_i\) par le même facteur et ne change donc pas l'ordre des \(u_i/\sigma_i\).</p>
<p>Le simulateur propose quatre fonctions de choix :</p>
<div class="cards">
  <div class="mini"><b>Priorité</b>
    \[ \chi(S) = \argmin\limits_{i \in S} \pi(i) \]
    pour un ordre \(\pi\) fixé sur les agents (rang 1 = servi en premier).</div>
  <div class="mini"><b>Tourniquet</b>
    \[ \chi_t(S) = \text{premier } i \in S \text{ après } p_t \]
    dans l'ordre circulaire \(A, B, C, \dots\) ; \(p_t\) est l'agent choisi à l'égalité précédente. \(\chi\) dépend alors du passé.</div>
  <div class="mini"><b>Au hasard</b>
    \[ \chi(S) \sim \mathcal{U}(S) \]
    tirage uniforme parmi les ex æquo (graine fixée : la trajectoire est reproductible).</div>
  <div class="mini"><b>Besoin</b>
    \[ \chi(S) = \argmin\limits_{i \in S'} \pi(i) \]
    où \(S' = \argmin_{i \in S} x_i\) : les ex æquo de plus petit besoin (ou, au choix, de plus grand besoin : \(\argmax\)), départagés par l'ordre \(\pi\).</div>
</div>

<h3>Politique de comparaison : le tourniquet simple</h3>
<div class="box def"><span class="tag">Définition — tourniquet simple</span>
On impose un ordre de passage \(o = (o_0, \dots, o_{n-1})\), une permutation de \(\A\), et on sert
\[
s(t) = o_{\,t \bmod n} .
\]
La suite des agents servis se répète indéfiniment, par exemple \(A\,B\,C\,A\,B\,C\,A\,B\,C \dots\) : la politique ne regarde ni les états ni les besoins.</div>
<div class="box rem"><span class="tag">Proposition</span>
Chaque agent est servi une fois tous les \(n\) instants, donc \(y_i(t) \to 1/n\) quel que soit son besoin.
<ul>
  <li>Si \(x_i > 1/n\), l'état \(u_i\) gagne au moins \(n\lambda_i - \sigma_i > 0\) à chaque tour : il <b>diverge</b>, même en abondance.</li>
  <li>Si \(x_i \leq 1/n\), \(u_i\) devient périodique, de période \(n\). Si de plus \(x_i < 1/n\), il finit par valoir \(0, \lambda_i, \dots, (n-1)\lambda_i\) sur chaque tour et gaspille \(\gamma_i = 1/n - x_i\) par instant.</li>
</ul>
En famine, au moins un besoin dépasse \(1/n\) ; à l'équilibre, aucun ne diverge seulement si \(x_i = 1/n\) pour tout \(i\).</div>

<h3>Services reçus</h3>
<div class="box def"><span class="tag">Définition — nombre de services, part reçue</span>
\[
N_i(t) = \sum_{k=0}^{t-1} \indic\bigl[s(k) = i\bigr],
\qquad
y_i(t) = \frac{N_i(t)}{t} \quad (t \geq 1).
\]</div>
<div class="box rem"><span class="tag">Remarque</span>
\(\displaystyle\sum_{i \in \A} N_i(t) = t\) et \(\displaystyle\sum_{i \in \A} y_i(t) = 1\). En famine, \(\sum_i x_i > 1 = \sum_i y_i(t)\) : les besoins ne peuvent pas tous être couverts.</div>
<div class="box def"><span class="tag">Définition — retard moyen</span>
\[
r_i(t) = x_i - y_i(t),
\qquad\text{et donc}\qquad
\sum_{i \in \A} r_i(t) = X - 1
\]
quelle que soit la politique : celle-ci ne fait que <b>répartir</b> cet écart entre les agents. À l'équilibre, \(\sum_i r_i(t) = 0\), et \(y_i = x_i\) pour tout \(i\) n'est qu'une des répartitions possibles.</div>

<h3>Gaspillage</h3>
<div class="box def"><span class="tag">Définition — gaspillage</span>
\[
g_i(t) = \indic\bigl[s(t) = i\bigr]\,\max\bigl(0,\; \sigma_i - \lambda_i - u_i(t)\bigr),
\qquad
\gamma_i(t) = \frac{g_i(t)}{\sigma_i},
\qquad
\Gamma(t) = \sum_{k=0}^{t-1} \sum_{i \in \A} \gamma_i(k).
\]
\(\gamma_i(t)\) est la fraction de la capacité de service perdue au plancher ; elle vaut au plus \(1 - x_i\).</div>
<div class="box rem"><span class="tag">Remarque — la dynamique en une ligne</span>
\[
u_i(t+1) = u_i(t) + \lambda_i - \sigma_i\, \indic\bigl[s(t) = i\bigr] + g_i(t)
\quad\Longrightarrow\quad
u_i(t) = u_i(0) + t\,\sigma_i\, r_i(t) + \sum_{k=0}^{t-1} g_i(k).
\]
Hors gaspillage, \(\sigma_i r_i(t)\) est la pente moyenne de l'état entre \(0\) et \(t\).</div>

<h3>Augmentation de ressource</h3>
<div class="box def"><span class="tag">Définition — apport ponctuel</span>
Un apport \((i, t, q)\) retire, une seule fois, \(q\) unités de plus à l'état de l'agent \(i\) à l'instant \(t\), qu'il soit servi ou non :
\[
u_i(t+1) = \max\bigl(0,\; u_i(t) + \lambda_i - \sigma_i\,\indic\bigl[s(t) = i\bigr] - q\bigr).
\]
Ce qui passe sous \(0\) est gaspillé.</div>
<div class="box def"><span class="tag">Définition — puissance de la ressource</span>
Une période de puissance \((f, t_0, t_1)\), avec \(f \in \{0{,}5 ; 0{,}6 ; \dots ; 2\}\) et \(t_1 \in \mathbb{N} \cup \{\infty\}\), multiplie toutes les capacités de service par \(f\) aux instants \(t_0 \leq t < t_1\). Les périodes qui se chevauchent se multiplient :
\[
F(t) = \prod_{k \,:\, t_{0,k} \leq t < t_{1,k}} f_k,
\qquad
\sigma_i(t) = F(t)\,\sigma_i,
\qquad
x_i(t) = \frac{x_i}{F(t)},
\qquad
X(t) = \frac{X}{F(t)} .
\]
La dynamique, le gaspillage et les besoins s'écrivent avec \(\sigma_i(t)\) à la place de \(\sigma_i\). Un facteur \(F > 1\) peut faire passer de la famine à l'abondance, un facteur \(F < 1\) l'inverse.</div>
<div class="box rem"><span class="tag">Remarque</span>
\(F(t)\,\sigma_i\) n'est pas toujours entier : les états deviennent des multiples de \(1/D\), où \(D\) est le dénominateur commun des facteurs \(F(t)\). Le simulateur calcule exactement, en multipliant tout par \(D\) (voir la note en fin de page). Si \(F(t)\,\sigma_i \leq \lambda_i\), servir \(i\) ne fait plus baisser son état.</div>
<div class="box rem"><span class="tag">Remarque — frustration pondérée</span>
À puissance constante et hors apports, diviser la dynamique par \(\sigma_i(t)\) et sommer donne
\[
\sum_{i \in \A} \frac{u_i(t+1) - u_i(t)}{\sigma_i(t)} = X(t) - 1 + \sum_{i \in \A} \gamma_i(t).
\]
À l'équilibre, \(\sum_i u_i / \sigma_i\) ne peut donc pas baisser : la frustration accumulée pendant une famine passagère reste.</div>

<h3>Régime asymptotique</h3>
<div class="box def"><span class="tag">Définition — suite ultimement périodique</span>
\((v(t))_{t}\) est ultimement périodique s'il existe \(\tau_0 \in \mathbb{N}\) et \(\tau \geq 1\) tels que \(v(t + \tau) = v(t)\) pour tout \(t \geq \tau_0\). Le plus petit \(\tau\) est la <b>période</b>, le plus petit \(\tau_0\) la <b>prépériode</b>.</div>
<div class="box def"><span class="tag">Définition — pic, creux, état moyen</span>
\[
\hat u_i = \limsup_{t \to \infty} u_i(t),
\qquad
\check u_i = \liminf_{t \to \infty} u_i(t),
\qquad
\bar u_i = \lim_{t \to \infty} \frac{1}{t} \sum_{k=0}^{t-1} u_i(k).
\]</div>
<div class="box rem"><span class="tag">Proposition</span>
Si \(u_i\) est ultimement périodique, de période \(\tau_i\) et de prépériode \(\tau_{0,i}\), alors \(\bar u_i\) existe et vaut la moyenne sur une période :
\[
\bar u_i = \frac{1}{\tau_i} \sum_{t=\tau_{0,i}}^{\tau_{0,i} + \tau_i - 1} u_i(t).
\]
Avec une politique déterministe, l'état suivant ne dépend que de l'état courant (et de la position du tourniquet \(\chi\), ou de \(t \bmod n\) pour le tourniquet simple) : dès qu'un état se répète après le dernier apport et le dernier changement de puissance, la trajectoire est ultimement périodique. L'onglet <b>Analyse</b> détecte \(\tau\) et \(\tau_0\) et affiche \(\hat u_i\), \(\check u_i\), \(\bar u_i\).</div>

<h3>Grandeurs sur les agents</h3>
\[
u_{\max}(t) = \max_{i \in \A} u_i(t), \qquad
u_{\min}(t) = \min_{i \in \A} u_i(t), \qquad
\langle u \rangle(t) = \frac{1}{n} \sum_{i \in \A} u_i(t),
\]
\[
\delta_i(t) = u_i(t) - \langle u \rangle(t), \qquad
e(t) = u_{\max}(t) - u_{\min}(t),
\qquad \sum_{i \in \A} \delta_i(t) = 0, \quad \max_{i} \lvert \delta_i(t) \rvert \leq e(t).
\]

<h3>Frustration relative</h3>
<p>Être dans les bouchons n'est désagréable que si l'on est impatient, ou si les autres avancent plus vite que nous. L'état \(u_i\) mesure l'impatience ; pour la comparaison, chaque agent a un <b>progrès normalisé</b>, ce qu'il a reçu compté en unités de son besoin.</p>
<div class="box def"><span class="tag">Définition — progrès, frustration relative et totale</span>
\[
P_k(0) = 0, \qquad P_k(t+1) = \beta\, P_k(t) + \frac{\indic[s(t) = k]}{x_k(t)}, \qquad \beta \in \left]0, 1\right],
\]
\[
R_i(t) = \mu_i \max\Bigl(0,\ \frac{1}{n-1} \sum_{j \neq i} P_j(t) - P_i(t)\Bigr),
\qquad U_i(t) = u_i(t) + R_i(t),
\]
avec \(\mu_i \geq 0\), nul par défaut (alors \(R = 0\) et \(U = u\)). Avec \(\beta = 1\), \(P_k\) est le progrès cumulé ; avec \(\beta < 1\), seule la vitesse récente compte. Variante : se comparer au plus rapide, \(\max_{j \neq i} P_j(t)\), au lieu de la moyenne. Option : ne se comparer que si l'on attend, \(R_i(t) = 0\) quand \(u_i(t) = 0\).</div>
<div class="box rem"><span class="tag">Remarques</span>
\(R_i\) est un niveau, pas un cumul : il ne passe pas par le plancher de \(u_i\), et retombe à 0 quand l'agent rattrape les autres. Si tout le monde a le même progrès (tout le monde est retardé de la même façon), \(R = 0\).
Avec \(\beta = 1\), à puissance constante et sans apport, la dynamique donne
\[
P_i(t) = t + \frac{u_i(0) - u_i(t) + W_i(t)}{\lambda_i},
\]
où \(W_i(t)\) est ce que \(i\) a perdu au plancher. Sans gaspillage, \(P_j - P_i\) est donc l'écart des états normalisés \(u_i/\lambda_i - u_j/\lambda_j\), à l'état initial près. La règle \(\argmax u_i/\lambda_i\) resserre ces états : en famine, elle sert chacun en proportion de \(x_i\), et \(R\) reste borné. Une part qui n'est pas proportionnelle aux besoins (le tourniquet en famine, ou les parts \(\max(x_i, \theta^*)\) de l'abondance) fait croître \(R\) linéairement.</div>
<p>La règle peut regarder \(U\) au lieu de \(u\) : \(s(t) = \chi\bigl(\argmax_i U_i(t)/\lambda_i\bigr)\). Les courbes, les indicateurs et les tableaux peuvent porter sur \(u\), \(R\) ou \(U\) ; le régime asymptotique reste celui de \(u\).</p>

<h3>Parts de référence</h3>
<p>L'histogramme de l'onglet Analyse compare les parts reçues à :</p>
<div class="cards">
  <div class="mini"><b>Famine</b> \[ y_i = \frac{x_i}{X} \] chacun reçoit la même fraction \(1/X\) de son besoin.</div>
  <div class="mini"><b>Équilibre</b> \[ y_i = x_i \] ni manque, ni surplus.</div>
  <div class="mini"><b>Abondance</b> \[ y_i = \max(x_i, \theta^*) \] où \(\theta^*\) vérifie \(\sum_{i} \max(x_i, \theta^*) = 1\) : les petits besoins sont relevés au niveau commun \(\theta^*\).</div>
</div>

<p class="note">Les valeurs sont entières sans perte de généralité : pour une politique fixée, multiplier \(u(0)\) et tous les \(\lambda_i, \sigma_i\) par un même entier \(k \geq 1\) multiplie chaque \(u_i(t)\) par \(k\), sans changer ni l'ordre entre les états ni les besoins.</p>
</section>`,

en: String.raw`
<section class="prose">
<p class="lead">A set \(\A = \{1, \dots, n\}\) of agents <b>share a single resource</b>. At each time step \(t \in \T = \{t \in \mathbb{N} : t < T\}\), the resource is allocated to <b>exactly one</b> agent.</p>

<h3>Agents and policy</h3>
<div class="box def"><span class="tag">Definition — service policy</span>
A service policy is a map \(s : \T \to \A\); \(s(t)\) is the agent served at time \(t\).</div>
<div class="box def"><span class="tag">Definition — choice function</span>
A choice function is a map \(\chi : \mathcal{P}(\A) \setminus \{\emptyset\} \to \A\) such that \(\chi(S) \in S\) for every \(S\). It breaks ties.</div>

<h3>Dynamics</h3>
<p>Each agent \(i\) has a <b>state</b> \(u_i(t) \in \mathbb{N}\) (its frustration) and two integer parameters: an <b>arrival step</b> \(\lambda_i \geq 1\) and a <b>service capacity</b> \(\sigma_i > \lambda_i\). The initial state \(u(0)\) is given.</p>
<div class="box def"><span class="tag">Definition — dynamics</span>
\[
u_i(t+1) =
\begin{cases}
  \max\bigl(0,\; u_i(t) + \lambda_i - \sigma_i\bigr) & \text{if } s(t) = i, \\[4pt]
  u_i(t) + \lambda_i & \text{otherwise.}
\end{cases}
\]</div>
${FIG_DYN("served", "An agent with λ = 1 and σ = 3 (x = 1/3), served at times 1 and 4. At every step the state receives λ, including when the agent is served (dashed); the service then removes σ. Over 3 steps, the three arrivals are exactly offset by one service.")}
<div class="box rem"><span class="tag">Remark</span>
The condition \(\sigma_i > \lambda_i\) ensures that being served strictly decreases a positive state.</div>

<h3>Need and load</h3>
<div class="box def"><span class="tag">Definition — need, load, regimes</span>
\[
x_i = \frac{\lambda_i}{\sigma_i} \in \,]0, 1[\,,
\qquad
X = \sum_{i \in \A} x_i .
\]
We speak of <b>abundance</b> if \(X < 1\), <b>balance</b> if \(X = 1\) and <b>scarcity</b> if \(X > 1\).</div>
${REGBAR("abundance", "balance", "scarcity", "current scenario")}

<h3>Policy under study</h3>
<div class="box key">
\[
s(t) = \chi\Bigl(\,\argmax\limits_{i \in \A} \frac{u_i(t)}{\lambda_i}\Bigr)
\]
<p class="c">Serve the agent whose <b>normalized state</b> \(u_i / \lambda_i\) is the largest; \(\chi\) breaks ties.</p></div>
<p>For comparison, the Policy menu also offers two variants of the same form, normalized differently: \(\argmax_i u_i(t)/\sigma_i\), and \(\argmax_i u_i(t)\), the most frustrated agent without normalization. Both comparisons are also done in integers; a power period multiplies every \(\sigma_i\) by the same factor and so does not change the order of the \(u_i/\sigma_i\).</p>
<p>The simulator offers four choice functions:</p>
<div class="cards">
  <div class="mini"><b>Priority</b>
    \[ \chi(S) = \argmin\limits_{i \in S} \pi(i) \]
    for a fixed order \(\pi\) on the agents (rank 1 = served first).</div>
  <div class="mini"><b>Round robin</b>
    \[ \chi_t(S) = \text{first } i \in S \text{ after } p_t \]
    in the circular order \(A, B, C, \dots\); \(p_t\) is the agent chosen at the previous tie. \(\chi\) then depends on the past.</div>
  <div class="mini"><b>Random</b>
    \[ \chi(S) \sim \mathcal{U}(S) \]
    uniform draw among tied agents (fixed seed: the trajectory is reproducible).</div>
  <div class="mini"><b>Need</b>
    \[ \chi(S) = \argmin\limits_{i \in S'} \pi(i) \]
    where \(S' = \argmin_{i \in S} x_i\): the tied agents with the smallest need (or, as chosen, the largest: \(\argmax\)), broken by the order \(\pi\).</div>
</div>

<h3>Baseline policy: simple round robin</h3>
<div class="box def"><span class="tag">Definition — simple round robin</span>
A service order \(o = (o_0, \dots, o_{n-1})\), a permutation of \(\A\), is imposed, and we serve
\[
s(t) = o_{\,t \bmod n} .
\]
The sequence of served agents repeats forever, for instance \(A\,B\,C\,A\,B\,C\,A\,B\,C \dots\): the policy looks neither at the states nor at the needs.</div>
<div class="box rem"><span class="tag">Proposition</span>
Each agent is served once every \(n\) steps, hence \(y_i(t) \to 1/n\) whatever its need.
<ul>
  <li>If \(x_i > 1/n\), the state \(u_i\) gains at least \(n\lambda_i - \sigma_i > 0\) at each round: it <b>diverges</b>, even in abundance.</li>
  <li>If \(x_i \leq 1/n\), \(u_i\) becomes periodic, with period \(n\). If moreover \(x_i < 1/n\), it ends up taking the values \(0, \lambda_i, \dots, (n-1)\lambda_i\) over each round and wastes \(\gamma_i = 1/n - x_i\) per step.</li>
</ul>
Under scarcity, at least one need exceeds \(1/n\); at balance, no state diverges only if \(x_i = 1/n\) for every \(i\).</div>

<h3>Services received</h3>
<div class="box def"><span class="tag">Definition — number of services, received share</span>
\[
N_i(t) = \sum_{k=0}^{t-1} \indic\bigl[s(k) = i\bigr],
\qquad
y_i(t) = \frac{N_i(t)}{t} \quad (t \geq 1).
\]</div>
<div class="box rem"><span class="tag">Remark</span>
\(\displaystyle\sum_{i \in \A} N_i(t) = t\) and \(\displaystyle\sum_{i \in \A} y_i(t) = 1\). Under scarcity, \(\sum_i x_i > 1 = \sum_i y_i(t)\): needs cannot all be met.</div>
<div class="box def"><span class="tag">Definition — average lag</span>
\[
r_i(t) = x_i - y_i(t),
\qquad\text{hence}\qquad
\sum_{i \in \A} r_i(t) = X - 1
\]
whatever the policy: the policy only <b>distributes</b> this gap among the agents. At balance, \(\sum_i r_i(t) = 0\), and \(y_i = x_i\) for all \(i\) is only one possible distribution.</div>

<h3>Waste</h3>
<div class="box def"><span class="tag">Definition — waste</span>
\[
g_i(t) = \indic\bigl[s(t) = i\bigr]\,\max\bigl(0,\; \sigma_i - \lambda_i - u_i(t)\bigr),
\qquad
\gamma_i(t) = \frac{g_i(t)}{\sigma_i},
\qquad
\Gamma(t) = \sum_{k=0}^{t-1} \sum_{i \in \A} \gamma_i(k).
\]
\(\gamma_i(t)\) is the fraction of service capacity lost at the floor; it is at most \(1 - x_i\).</div>
<div class="box rem"><span class="tag">Remark — the dynamics in one line</span>
\[
u_i(t+1) = u_i(t) + \lambda_i - \sigma_i\, \indic\bigl[s(t) = i\bigr] + g_i(t)
\quad\Longrightarrow\quad
u_i(t) = u_i(0) + t\,\sigma_i\, r_i(t) + \sum_{k=0}^{t-1} g_i(k).
\]
Without waste, \(\sigma_i r_i(t)\) is the average slope of the state between \(0\) and \(t\).</div>

<h3>Resource augmentation</h3>
<div class="box def"><span class="tag">Definition — one-off boost</span>
A boost \((i, t, q)\) removes, once, \(q\) extra units from the state of agent \(i\) at time \(t\), whether it is served or not:
\[
u_i(t+1) = \max\bigl(0,\; u_i(t) + \lambda_i - \sigma_i\,\indic\bigl[s(t) = i\bigr] - q\bigr).
\]
What falls below \(0\) is wasted.</div>
<div class="box def"><span class="tag">Definition — resource power</span>
A power period \((f, t_0, t_1)\), with \(f \in \{0.5, 0.6, \dots, 2\}\) and \(t_1 \in \mathbb{N} \cup \{\infty\}\), multiplies every service capacity by \(f\) at times \(t_0 \leq t < t_1\). Overlapping periods multiply:
\[
F(t) = \prod_{k \,:\, t_{0,k} \leq t < t_{1,k}} f_k,
\qquad
\sigma_i(t) = F(t)\,\sigma_i,
\qquad
x_i(t) = \frac{x_i}{F(t)},
\qquad
X(t) = \frac{X}{F(t)} .
\]
The dynamics, the waste and the needs are written with \(\sigma_i(t)\) instead of \(\sigma_i\). A factor \(F > 1\) can turn scarcity into abundance, a factor \(F < 1\) the reverse.</div>
<div class="box rem"><span class="tag">Remark</span>
\(F(t)\,\sigma_i\) is not always an integer: states become multiples of \(1/D\), where \(D\) is the common denominator of the factors \(F(t)\). The simulator computes exactly, by multiplying everything by \(D\) (see the note at the end of the page). If \(F(t)\,\sigma_i \leq \lambda_i\), serving \(i\) no longer decreases its state.</div>
<div class="box rem"><span class="tag">Remark — weighted frustration</span>
At constant power and without boosts, dividing the dynamics by \(\sigma_i(t)\) and summing gives
\[
\sum_{i \in \A} \frac{u_i(t+1) - u_i(t)}{\sigma_i(t)} = X(t) - 1 + \sum_{i \in \A} \gamma_i(t).
\]
At balance, \(\sum_i u_i / \sigma_i\) therefore cannot decrease: the frustration accumulated during a temporary scarcity remains.</div>

<h3>Asymptotic regime</h3>
<div class="box def"><span class="tag">Definition — ultimately periodic sequence</span>
\((v(t))_{t}\) is ultimately periodic if there exist \(\tau_0 \in \mathbb{N}\) and \(\tau \geq 1\) such that \(v(t + \tau) = v(t)\) for all \(t \geq \tau_0\). The smallest \(\tau\) is the <b>period</b>, the smallest \(\tau_0\) the <b>pre-period</b>.</div>
<div class="box def"><span class="tag">Definition — peak, trough, mean state</span>
\[
\hat u_i = \limsup_{t \to \infty} u_i(t),
\qquad
\check u_i = \liminf_{t \to \infty} u_i(t),
\qquad
\bar u_i = \lim_{t \to \infty} \frac{1}{t} \sum_{k=0}^{t-1} u_i(k).
\]</div>
<div class="box rem"><span class="tag">Proposition</span>
If \(u_i\) is ultimately periodic, with period \(\tau_i\) and pre-period \(\tau_{0,i}\), then \(\bar u_i\) exists and equals the mean over one period:
\[
\bar u_i = \frac{1}{\tau_i} \sum_{t=\tau_{0,i}}^{\tau_{0,i} + \tau_i - 1} u_i(t).
\]
With a deterministic policy, the next state depends only on the current one (and on the position of the round robin \(\chi\), or on \(t \bmod n\) for the simple round robin): as soon as a state repeats after the last boost and the last power change, the trajectory is ultimately periodic. The <b>Analysis</b> tab detects \(\tau\) and \(\tau_0\) and shows \(\hat u_i\), \(\check u_i\), \(\bar u_i\).</div>

<h3>Quantities over agents</h3>
\[
u_{\max}(t) = \max_{i \in \A} u_i(t), \qquad
u_{\min}(t) = \min_{i \in \A} u_i(t), \qquad
\langle u \rangle(t) = \frac{1}{n} \sum_{i \in \A} u_i(t),
\]
\[
\delta_i(t) = u_i(t) - \langle u \rangle(t), \qquad
e(t) = u_{\max}(t) - u_{\min}(t),
\qquad \sum_{i \in \A} \delta_i(t) = 0, \quad \max_{i} \lvert \delta_i(t) \rvert \leq e(t).
\]

<h3>Relative frustration</h3>
<p>Being stuck in traffic is unpleasant only if one is impatient, or if the others move faster than we do. The state \(u_i\) measures impatience; for the comparison, each agent has a <b>normalized progress</b>, what it has received counted in units of its need.</p>
<div class="box def"><span class="tag">Definition — progress, relative and total frustration</span>
\[
P_k(0) = 0, \qquad P_k(t+1) = \beta\, P_k(t) + \frac{\indic[s(t) = k]}{x_k(t)}, \qquad \beta \in \left]0, 1\right],
\]
\[
R_i(t) = \mu_i \max\Bigl(0,\ \frac{1}{n-1} \sum_{j \neq i} P_j(t) - P_i(t)\Bigr),
\qquad U_i(t) = u_i(t) + R_i(t),
\]
with \(\mu_i \geq 0\), zero by default (then \(R = 0\) and \(U = u\)). With \(\beta = 1\), \(P_k\) is the cumulative progress; with \(\beta < 1\), only recent speed matters. Variant: compare with the fastest, \(\max_{j \neq i} P_j(t)\), instead of the mean. Option: compare only while waiting, \(R_i(t) = 0\) when \(u_i(t) = 0\).</div>
<div class="box rem"><span class="tag">Remarks</span>
\(R_i\) is a level, not a running total: it does not go through the floor of \(u_i\), and falls back to 0 when the agent catches up. If everyone has the same progress (everyone is delayed in the same way), \(R = 0\).
With \(\beta = 1\), at constant power and without boosts, the dynamics give
\[
P_i(t) = t + \frac{u_i(0) - u_i(t) + W_i(t)}{\lambda_i},
\]
where \(W_i(t)\) is what \(i\) has lost at the floor. Without waste, \(P_j - P_i\) is thus the gap between normalized states \(u_i/\lambda_i - u_j/\lambda_j\), up to the initial state. The rule \(\argmax u_i/\lambda_i\) keeps these states together: under scarcity it serves each agent in proportion to \(x_i\), and \(R\) stays bounded. A share that is not proportional to needs (round robin under scarcity, or the shares \(\max(x_i, \theta^*)\) of abundance) makes \(R\) grow linearly.</div>
<p>The rule can look at \(U\) instead of \(u\): \(s(t) = \chi\bigl(\argmax_i U_i(t)/\lambda_i\bigr)\). Curves, indicators and tables can use \(u\), \(R\) or \(U\); the asymptotic regime remains that of \(u\).</p>

<h3>Reference shares</h3>
<p>The histogram of the Analysis tab compares received shares with:</p>
<div class="cards">
  <div class="mini"><b>Scarcity</b> \[ y_i = \frac{x_i}{X} \] each agent receives the same fraction \(1/X\) of its need.</div>
  <div class="mini"><b>Balance</b> \[ y_i = x_i \] neither shortfall nor excess.</div>
  <div class="mini"><b>Abundance</b> \[ y_i = \max(x_i, \theta^*) \] where \(\theta^*\) satisfies \(\sum_{i} \max(x_i, \theta^*) = 1\): small needs are raised to the common level \(\theta^*\).</div>
</div>

<p class="note">Integer values lose no generality: for a fixed policy, multiplying \(u(0)\) and every \(\lambda_i, \sigma_i\) by the same integer \(k \geq 1\) multiplies each \(u_i(t)\) by \(k\), changing neither the order between states nor the needs.</p>
</section>`,
};
