/** Hardcoded fallback list of ~100 of the largest US-listed companies; symbols without Alpaca bars are skipped. */
export const TOP_100: [string, string][] = [
  ["NVDA","NVIDIA"],["MSFT","Microsoft"],["AAPL","Apple"],["GOOGL","Alphabet"],["AMZN","Amazon"],["META","Meta Platforms"],["AVGO","Broadcom"],["TSLA","Tesla"],["BRK.B","Berkshire Hathaway"],["LLY","Eli Lilly"],
  ["JPM","JPMorgan Chase"],["WMT","Walmart"],["V","Visa"],["ORCL","Oracle"],["MA","Mastercard"],["XOM","Exxon Mobil"],["NFLX","Netflix"],["COST","Costco"],["JNJ","Johnson & Johnson"],["HD","Home Depot"],
  ["PG","Procter & Gamble"],["ABBV","AbbVie"],["BAC","Bank of America"],["PLTR","Palantir"],["UNH","UnitedHealth"],["KO","Coca-Cola"],["AMD","AMD"],["CRM","Salesforce"],["CVX","Chevron"],["CSCO","Cisco"],
  ["WFC","Wells Fargo"],["PM","Philip Morris"],["IBM","IBM"],["ABT","Abbott"],["MS","Morgan Stanley"],["GS","Goldman Sachs"],["MCD","McDonald's"],["LIN","Linde"],["AXP","American Express"],["GE","GE Aerospace"],
  ["INTU","Intuit"],["DIS","Disney"],["NOW","ServiceNow"],["MRK","Merck"],["T","AT&T"],["PEP","PepsiCo"],["RTX","RTX"],["UBER","Uber"],["CAT","Caterpillar"],["TMO","Thermo Fisher"],
  ["VZ","Verizon"],["BKNG","Booking"],["ISRG","Intuitive Surgical"],["QCOM","Qualcomm"],["ADBE","Adobe"],["SCHW","Charles Schwab"],["BLK","BlackRock"],["AMGN","Amgen"],["C","Citigroup"],["TXN","Texas Instruments"],
  ["BA","Boeing"],["SPGI","S&P Global"],["ANET","Arista Networks"],["NEE","NextEra Energy"],["BSX","Boston Scientific"],["AMAT","Applied Materials"],["PGR","Progressive"],["SYK","Stryker"],["DHR","Danaher"],["HON","Honeywell"],
  ["UNP","Union Pacific"],["MU","Micron"],["GILD","Gilead"],["PFE","Pfizer"],["TJX","TJX"],["LOW","Lowe's"],["DE","Deere"],["ETN","Eaton"],["ADP","ADP"],["CMCSA","Comcast"],
  ["PANW","Palo Alto Networks"],["LRCX","Lam Research"],["KLAC","KLA"],["COP","ConocoPhillips"],["APH","Amphenol"],["CRWD","CrowdStrike"],["MDT","Medtronic"],["VRTX","Vertex"],["ADI","Analog Devices"],["SBUX","Starbucks"],
  ["MO","Altria"],["CB","Chubb"],["LMT","Lockheed Martin"],["MMC","Marsh McLennan"],["SO","Southern Co."],["KKR","KKR"],["INTC","Intel"],["ICE","Intercontinental Exchange"],["PLD","Prologis"],["SHOP","Shopify"],
];
export const TOP_100_NAMES = new Map(TOP_100);
