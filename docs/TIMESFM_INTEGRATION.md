# Google Research TimesFM integration

## Purpose

TimesFM is an optional forecasting engine for the Analytics Agent. It is intended for time-series forecasting from historical observations such as daily sessions, Search Console clicks/impressions, YouTube views, affiliate clicks, and revenue events. It is not a conversational LLM and does not replace Gemini or Groq.

Upstream project: https://github.com/google-research/timesfm

## Model and licensing decision

- TimesFM 3.0 is the current upstream model generation.
- The self-hosted TimesFM 3.0 pretrained weights are distributed under a non-commercial license and must not be used for commercial or production workloads.
- For commercial/production TimesFM 3.0 usage, use an authorized Google Cloud managed route such as BigQuery ML, subject to Google Cloud terms.
- TimesFM 2.5 weights are Apache-2.0 and are a possible self-hosted alternative, subject to dependency, hardware, and operational validation.
- The upstream repository states that its open version is not an officially supported Google product.

## AZAD AI COMMANDER integration status

The Analytics Agent registry now advertises the time_series_forecasting capability, but the agent remains planned. No forecast endpoint, BigQuery dataset, billing project, or model runtime is currently configured. The Commander must not report TimesFM as connected, healthy, or producing forecasts until an actual inference request succeeds and its output is validated.

## Deployment approach

Do not install PyTorch or download model weights into the existing Node.js Render web service. The current web service is not a validated TimesFM inference environment, and adding a large ML runtime there risks memory pressure and slow/cold starts.

Preferred production path:
1. Use BigQuery ML with the authorized TimesFM model for commercial forecasting, or provision a separately managed inference worker with an approved model/license.
2. Store provider configuration and credentials only in the encrypted vault.
3. Add a dedicated forecasting adapter with bounded request size, timeouts, retries, and strict input validation.
4. Require a timestamped numeric series with documented cadence and sufficient history.
5. Return forecast horizon, point forecasts, uncertainty/quantiles where supported, source window, model/version, and run timestamp.
6. Persist forecast provenance and compare forecasts with later actuals before reporting accuracy.
7. Keep forecasts advisory; never present predictions as actual revenue, traffic, or guaranteed outcomes.

## Activation requirements

Before implementation can be activated, configure an approved inference route and its required project/dataset/endpoint details through the secure integration setup. Never ask users to paste secrets into chat. The implementation must then add the official minimum OAuth/API permissions, verify a live inference request, add tests, and only then change the agent status from planned to active.
