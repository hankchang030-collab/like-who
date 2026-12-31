// 網站設定。老師密碼不要寫在這裡，這個檔案任何人都看得到。
const CONFIG = {
  // 第二步部署 Google 後端後，把網址貼在引號中間
  API_URL: 'https://script.google.com/macros/s/AKfycbwKdrhjgDo1tPxcHVKEAtOFpXTRi0VYTsdJGuNb0-O_JFUw9M66u71wK_Lr0i9kTbsw/exec',
  // 學生可以選的班級。修改時，後端 Code.gs 的 CLASSES 也要同步改
  CLASSES: ['203', '205', '211'],
  // 每班的場次（上課那天的月日）。隔天再打開，也會讀回同一場的結果。
  // 第一個是主要場次；後面的只用來找之前記在別天的人。下次重新上課，把日期換掉就好。
  // 沒寫的班級用當天日期；網址有寫 session= 時，以網址為準
  SESSIONS: { '203': ['1230', '1231'], '205': ['1230', '1231'], '211': ['1231'] }
};
