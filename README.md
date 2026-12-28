# JohnnyENAS 實驗統計

[開啟展示網站](https://johnnychao91.github.io/JohnnyENAS-Statistics/)

展示 NAS101 與 NAS201 的驗證 Front、搜尋 Front、HV／IGD 收斂曲線、統計檢定、演化過程與指標相關係數。請使用近期版本的瀏覽器，輸入展示者提供的密碼。資料為靜態快照，所有互動計算都在瀏覽器執行。

[演化過程](https://johnnychao91.github.io/JohnnyENAS-Statistics/#evolution) 沿用實驗清單。先勾選實驗和 seed，再選擇一個 run 播放、跳到指定世代或統計區間內的連線與操作次數。展示版只載入精簡架構和世代。載入相符的本機 JSONL 或 JSONL.gz 可查看詳細分數與排名，檔案只在瀏覽器中讀取。

[演化功能模擬](https://johnnychao91.github.io/JohnnyENAS-Statistics/#simulation) 在 5,000 個合成架構上展示 PS 父代挑選和 ES 環境選擇。可分別設定兩者的啟用區間，拖曳進度查看親子配對、留存結果與截斷層。切換驗證與搜尋 Front 可從不同座標觀察同一批架構。模擬與真實實驗資料分開。

[統計檢定](https://johnnychao91.github.io/JohnnyENAS-Statistics/#tests) 針對最終 HV、IGD 分別做雙尾等變異獨立樣本 t 檢定。預設「指定 Baseline＋Holm」，也可選未校正、Bonferroni、Holm 或舊版。舊版將原始 p 值與 0.05 ÷ 有效實驗數比較。左側勾選控制矩陣顯示，隱藏實驗會保留在校正範圍內。重現舊報告時，勾選當時的實驗和 seed，再到「統計校正範圍」按「改用左側勾選」。

前三個圖表頁面預設使用 Matplotlib。首次開啟時，瀏覽器會從 jsDelivr 載入 Pyodide 0.29.3 與繪圖套件。可拖曳平移、滾輪縮放或雙擊還原視野。若套件無法載入，頁面會切換到 Plotly，也可以自行選擇繪圖引擎。

三個圖表頁面的 Run 選單都可依最終驗證分數選取 run。best HV run 取最高 HV，best IGD run 取最低 IGD，worst HV run 取最低 HV，worst IGD run 取最高 IGD。median HV run 和 median IGD run 分別取最接近該實驗 HV 或 IGD 中位數的實際 run。各實驗只比較勾選的 seed，同分或等距時取清單位置較前者。圖例的 #N 為從 0 起算的原清單位置。收斂曲線兩張圖使用同一個 run，參考 Front 依各實驗選到的 seed 去重顯示。

網站以 Cookie 記住頁面和基本繪圖選項，以瀏覽器的 localStorage 保存實驗勾選、seed、參考 Front、座標、圖例、線條和相關係數設定。按「鎖定」可退出展示並保留偏好。在「複製設定」底部按「刪除 Cookie」並確認後，會清除這個瀏覽器的本站偏好並保持登入。

按「複製設定」可用 Ctrl+C 複製文字或匯出 JSON。在另一個瀏覽器登入後開啟同一視窗，以 Ctrl+V 貼上或匯入 JSON，再按「套用設定」。這會取代目的端的本站設定，可先匯出原設定備份。設定檔包括群組、實驗、seed、篩選文字和自訂圖例，不含登入資訊或實驗原檔。

[論文庫](https://johnnychao91.github.io/JohnnyENAS-Statistics/#papers) 可在「資料狀態」選擇「可讀中英全文」。第一次開啟時請掃描私人閱讀卡，或在「解鎖中英全文」貼上閱讀碼。手機與電腦都可直接切換中文、英文及中英對照。插圖會按需載入，點圖片可放大。原始 PDF 請從原文來源查閱。

閱讀碼獨立於展示站密碼。勾選記住此瀏覽器後，重新開啟網站可繼續閱讀。若要清除閱讀權限，可選「中英全文已解鎖 → 鎖定全文並忘記此裝置」，或使用網站的「鎖定」。閱讀權限不會隨複製設定轉移。

圖表使用 [Noto Sans TC](https://github.com/google/fonts/tree/main/ofl/notosanstc) 的 400 字重，附有 [SIL 開放字型授權](NotoSansTC-OFL.txt) 及 [Plotly.js 授權](plotly.LICENSE.txt)。
