# AdsOS 4.0 广告展示 SDK 与 Runner

> 状态：4.0 客户端/Web SDK 资产与 3.0 历史来源投影已准备，CI 检查不替代真实宿主与广告联调验收 | 更新：2026-11-25

只包含 AdsOS 4.0 六目标客户端 SDK 与网页 SDK/Prebid/VAST 源码（位于 `v4/sdks/` 与 `v4/websdk/assets/`，从 `ad-display` 审定提交投影）及 3.0 历史参考（`legacy-v3/`），不包含广告投放服务端、账本、风控、运行配置或密钥。

源码按原路径位于legacy-v3/modules/ad-suite/sdk和legacy-v3/modules/ad-suite/web/sdk。保留原客户端MIT LICENSE与NOTICE；原README中的旧CI状态、公开仓库和3.0接口仅为历史，不是本仓或4.0验收结果。

`python3 tools/check_public.py`核对公开范围及固定来源。GitHub Actions手动运行六目标源码/单元/编译/分析检查，使用明确的历史客户端输入，不把CI绿灯当作4.0展示、计费、与服务端集成或真实设备通过。

后续DSP-05必须交真实宿主渲染、事件、同意拒绝、无填充/失败、视频与升级兼容的证据。Android/iOS模拟器、Unity合法Editor和移动真机各自记录；本轮没有这些通过结果。

所有Runner只用GitHub托管环境，只读权限、不持久化Git凭据、不提供私服/SSH/云密钥或生产广告请求。不会把公开PR接入带私密网络权限的自托管Runner。
