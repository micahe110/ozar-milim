# אוצר מילים — אפליקציה להתקנה מ־GitHub Pages

## הקמה (חד־פעמית, מהמחשב או מהטלפון)
1. ב־GitHub: New repository, למשל `ozar-milim`, ציבורי (Public).
2. Add file ← Upload files: גוררים את כל תוכן ה־zip כולל התיקייה `data`. Commit.
3. Settings ← Pages ← Source: Deploy from a branch ← `main` / `(root)` ← Save. אחרי כדקה האתר עולה ב־
   `https://<השם-שלך>.github.io/ozar-milim/`
4. בכרום באנדרואיד פותחים את הכתובת ← תפריט ← **התקנת אפליקציה** (Install app / Add to Home screen).
5. טוקן לעדכון אוטומטי: GitHub ← Settings ← Developer settings ← Personal access tokens ← Fine-grained tokens ← Generate:
   Repository access = Only select repositories (המאגר הזה בלבד), Permissions ← Contents = Read and write.
   באפליקציה: «הגדרות גיטהב» ← הדבקת הטוקן ← שמירה וסנכרון. (שם המשתמש והמאגר ימולאו לבד.)

## שימוש שוטף
MyBible ← Export into commentaries module ← באפליקציה «ייבוא הערות (SQLite)» ← בחירת הקובץ.
הערכים החדשים נקלטים, והמילון נשלח ל־`data/entries.json` ב־GitHub אוטומטית. בכל מכשיר אחר האפליקציה מושכת את הגרסה העדכנית בפתיחה.

## הערות
- המילון והמודול נשמרים גם במכשיר, והאפליקציה עובדת בלי רשת. שינויים שנעשו בלי רשת נשלחים כשהחיבור חוזר.
- אתר Pages חינמי הוא ציבורי: גם המילון וגם קובץ המודול גלויים לכולם. אם לא רוצים את המודול בגיטהב, מוחקים את `data/module.SQLite3.gz` מהמאגר, ובאפליקציה טוענים את המודול פעם אחת ב־«טעינת מודול תנ״ך» (הוא נשמר במכשיר).
- אחרי שינוי בקבצי האפליקציה עצמה (לא במילון): מעלים ל־GitHub ולוחצים באפליקציה «עדכון האפליקציה».
- הטוקן נשמר רק במכשיר, ונשלח רק ל־api.github.com.
