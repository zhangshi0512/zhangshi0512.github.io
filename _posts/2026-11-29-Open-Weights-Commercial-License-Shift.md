---
title: "Open Weights Commercial License Shift"
date: 2026-11-29
source: https://x.com/Simonsterrific/status/2127045063872246093
source_id: "2127045063872246093"
tags: [X Article]
---

![Cover](assets/x-articles/2127045063872246093-cover.jpg)

Open weights are not going away. Free commercial use is the part being quietly withdrawn.

That is the useful half of the prediction attributed to OpenCode's Dax Raad. He expects most open-weight model makers to add commercial restrictions within roughly six months, and names DeepSeek as the one lab still committed to openness as a long-term goal rather than a market-entry tactic.¹ The exact wording matters. He is describing a tightening of commercial licences, not a decision to stop publishing weights. Those are two different things, and conflating them is already producing bad advice.

The turn is visible in the data. Hugging Face's August report, State of Open Models: Summer 2026 Observations, found that of 178 Chinese releases above 20B parameters this year, 59% carry Apache 2.0 and 22% carry MIT, with almost none carrying non-commercial restrictions. Then it adds the exception: at the very top of the frontier, Kimi K3 and Qwen 3.8 2.4T "started to include some non-commercial restrictions and revenue share requirements to their licenses."²

The mid-band is still open. The frontier is where the terms change.

![*Licence declared on models released January–July 2026. Source: Hugging Face](https://pbs.twimg.com/media/HYTD8BvacAATKnE.jpg)

What those restrictions target is more revealing than the fact that they exist. 

Qwen3.8-Flash-Next ships under the Qwen Community License 1.0: use, modification, hosting and derivatives are granted, but a "Model as a Service" or "AI Work Assistant" business needs a separate licence from Qwen before commercial use, while deployments that never expose the model, its outputs or its capabilities to third parties keep an internal-use carve-out.⁵ 

Kimi K3 is MIT-shaped for most of its length, then adds a trigger: a licensee whose MaaS business pushes aggregate group revenue past 20 million over any consecutive 12 months must sign a separate agreement with Moonshot, and products above 100 million monthly active users or 20 million in monthly revenue must display "Kimi K3" in the interface.³ 

The same structure appears across the industry at different price points: Kimi K3 at 20M, Qwen3.8-Max at 50M, GLM-5.3 at $10B.⁴ 

DeepSeek V4.1 Flash still carries plain MIT, with nothing attached beyond keeping the notice.⁶

![Illustration: the commercial grant is narrowing while weights stay downloadable.](https://pbs.twimg.com/media/HYTEIn0bsAA014x.png)

Why would a lab loosen its grip now? Because the open-source story was borrowed from software, and the economics do not transfer. Traditional open source spends mostly on people; once the code exists, a copy costs almost nothing to distribute. 

A frontier model is different. Pretraining is one bill, post-training and reinforcement learning are another, and synthetic data generation plus continuous iteration keep the meter running. Every flagship generation is a fresh round of capital.

Hugging Face put the point plainly in the same report: "The licence is not the business model. The weights are given away on the most permissive terms available. The return has to come from somewhere else: API and cloud business, hardware and platform positioning, or the ecosystem position itself."²

![Illustration: costs concentrate upstream while revenue disperses downstream.](https://pbs.twimg.com/media/HYTEe7yaMAAZQIQ.png)

The cost is concentrated. The revenue is dispersed.

A lab spends a fortune training a model and releases it under MIT. An inference provider with cheaper power and better batching sells API access below the lab's own price. An agent vendor routes across a dozen such models and charges a subscription on top. The GPU vendor sells into every layer. The party that carried the technical risk may capture the least of the resulting margin.

This is tolerable when the lab has another business to feed. For Alibaba, open weights pull developers into cloud infrastructure. For NVIDIA, a crowded open-model ecosystem is a reason to buy more accelerators. For a venture-backed model company with a large valuation and a revenue story to defend, indirect benefits do not pay salaries.

So the more likely outcome is not a return to closed source. It is tiering. 

Small models stay under MIT or Apache 2.0 to keep the community and the long tail of developers. Flagships remain downloadable but large-scale commercial hosting needs a conversation. Individuals and researchers use them free; companies monetising access sign a contract. On the Hub nothing appears to change. In commercial terms, almost everything does.⁸

OpenCode is unusually exposed to this shift because its entire product is built on decoupling. The harness layer is designed so a user is never locked to one model provider. OpenCode Go, its $10-per-month plan, was reported to have reached break-even for two consecutive weeks in September, bundling models from Kimi K3 to DeepSeek V4.1 Flash.⁷ That works only while the upstream pool stays large, cheap and freely deployable. If every major lab needs its own commercial agreement before a third-party agent can serve its weights, switching models stays technically free and becomes commercially expensive.

Model routing used to be an engineering problem: intelligence, latency, token cost, context length, tool calling. It now acquires a second layer of terms: licence tiers, revenue share, supplier negotiation and compliance exposure. Model agnostic was an architecture claim; increasingly it is also a procurement question.

Open weights are a distribution strategy, not a business model.

DeepSeek's position should not be read as a safe harbour. Its ownership, funding and stated goals differ from a venture-backed lab under pressure to show quarterly revenue growth, and its release record so far really is more permissive. But willingness to open is not the same as the economic capacity to keep opening at the frontier. Training costs rise every generation. A lab's current strategy is not a permanent promise, and extending a current strategy into a five-year forecast is how most infrastructure bets go wrong.

The counterweight is competition. While someone is trying to unseat the leader, permissive licensing stays the cheapest way to buy ecosystem gravity. Qwen has accumulated 151,448 derivative models on the Hub, 2.6 times Meta's total footprint, and almost all of that work was built by the community rather than by Qwen itself.² A lab that keeps MIT while rivals tighten terms gets developers, inference partners and application builders at a lower acquisition cost.

![Derivative model counts, January to July 2026. Source: Hugging Face](https://pbs.twimg.com/media/HYTFDoOaQAAz8rM.jpg)

That pressure is not hypothetical. Chinese labs held the frontier ceiling through 2026, with the largest open releases reaching the 2.8T-parameter class, while most US labs in the same size band sat under 130B or published under custom terms.² As long as that gap in strategy persists, a permissive licence remains a weapon, not a charity.

![Selected flagship releases above 100B parameters. Source: Hugging Face](https://pbs.twimg.com/media/HYTFc0AaQAAi9vu.jpg)

There is a floor under all of this, and it is easy to miss. A licence granted at release does not expire because a later version changes terms. Weights already published under MIT or Apache 2.0 keep that grant. What narrows is access to the newest capability on the same terms, not the existence of yesterday's open models.

A licence granted is a licence kept.

The thing to watch in 2027 is whether the frontier settles into an open-core shape, and where bargaining power ends up between the labs that train models and the harnesses that own users, workflows and data. If model capability converges, the entry point, the data and the harness grow more valuable, and the lab's leverage falls. If the best model keeps a durable lead, the lab can tighten terms and charge the difference.

![Illustration: open core applied to weights, not a return to closed source.](https://pbs.twimg.com/media/HYTFtiya4AATRcn.png)

Open models will not disappear. But free access to frontier intelligence, free deployment of it, and free sale of it are becoming three different things...

## Sources

[1] RSS.bz / @thdxr, "Open-Weight Model Makers Face Commercial Restrictions as Funding Pressure Mounts" — secondhand aggregation of a Dax Raad post predicting commercial restrictions within six months; original post not independently retrieved. [https://rss.bz/post/open-weight-models-commercial-restrictions](https://rss.bz/post/open-weight-models-commercial-restrictions)

[2] Hugging Face, "State of Open Models: Summer 2026 Observations" — August 2026 report on licensing, derivatives and the frontier ceiling. [https://huggingface.co/blog/state-of-open-models-summer-2026](https://huggingface.co/blog/state-of-open-models-summer-2026)

[3] Moonshot AI, "Kimi K3 License" — verbatim licence text: the $20M MaaS trigger and the naming threshold. [https://huggingface.co/buckets/DevCxrbon/Kimi-K3-bucket/tree/LICENSE](https://huggingface.co/buckets/DevCxrbon/Kimi-K3-bucket/tree/LICENSE)

[4] K3-KIMI, "Kimi K3 License Explained: Commercial Use, the $20M Rule & Limits" — comparison of K3, Qwen3.8-Max and GLM-5.3 thresholds. [https://k3-kimi.com/blog/kimi-k3-license](https://k3-kimi.com/blog/kimi-k3-license)

[5] OrcaRouter, "Qwen3.8-Flash-Next: What's Confirmed, What You Can Actually Download, and What to Run Instead" — Qwen Community License 1.0 terms for MaaS and AI Work Assistant. [https://www.orcarouter.ai/blog/qwen-3-8-flash-next](https://www.orcarouter.ai/blog/qwen-3-8-flash-next)

[6] Hugging Face, "DeepSeek-V4.1-Flash" — model card showing the MIT licence. [https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash)

[7] AIBase, "Monthly Fee of $10! OpenCode Go, an Open-Source AI Coding Tool, Announces Break-Even" — September 2026 report on OpenCode Go. [https://www.aibase.com/news/www.aibase.com/news/31022](https://www.aibase.com/news/www.aibase.com/news/31022)

[8] AILog, "Download is free, commercial use is not: the licensing watershed HF Summer 2026 buried under the headlines" — English analysis of the report's licensing section. [https://www.aimodeling.com/en/news/slug/frontier-license-shift-hf-summer-2026](https://www.aimodeling.com/en/news/slug/frontier-license-shift-hf-summer-2026)

---

_Originally published on [X](https://x.com/Simonsterrific/status/2127045063872246093)._
