# Draft Message to MARTA Developer Relations

Send via MARTA's Developer Resource Contact Us form (<https://itsmarta.com/app-developer-resources.aspx>) to ask for an official CQ400 indicator in the Rail Realtime API and clarify licensing terms before any commercial use.

---

**Subject:** Request: Official CQ400 train-type field in Rail Realtime API & open-data clarification

Hello MARTA Developer & Open Data Team,

Thank you for maintaining the public GTFS and Rail Realtime RESTful APIs—and congratulations on bringing the new Stadler CQ400 railcars into passenger service!

I'm maintaining a small, free, open-source web companion called **Catch ATL** (MIT license, zero ads, no MARTA logos or trademarks, clearly marked unofficial). Riders are excited to try the new CQ400 trains, and right now the documented `GetRealtimeArrivals` response doesn't include a field identifying which `TRAIN_ID`s are CQ400 trainsets.

Two quick questions:

1. **Could you add an optional field** (e.g., `IS_CQ400: "true"` or `RAILCAR_MODEL: "CQ400"`) to the Rail Realtime RESTful JSON response, or share an approved public list of active CQ400 train IDs so community tools don't have to guess or scrape the website?
2. **Terms clarification:** Your website terms prohibit commercial use of MARTA Marks and website content without written consent. Does that restriction also apply to displaying derived arrival times from the Rail Realtime API if a future project offers optional local sponsorships (still without using MARTA Marks or claiming affiliation)?

Thanks for your time and for supporting Atlanta's transit community.

Best regards,  
[Your Name]  
[Repository URL: https://github.com/paul202030/catch-atl]
