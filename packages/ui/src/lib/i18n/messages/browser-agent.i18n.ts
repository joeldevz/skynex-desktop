const browserAgentI18n = {
  en: ['Skynex is in control', 'Take over', 'Stop', 'Return to Skynex', 'You have control', 'Browsing the web', 'Waiting for you', 'You took control of the browser. Skynex waits without touching this tab.'],
  es: ['Skynex tiene el control', 'Tomar control', 'Detener', 'Devolver a Skynex', 'Tú tienes el control', 'Navegando por la web', 'Esperando tu ayuda', 'Tomaste el control del navegador. Skynex espera sin tocar esta pestaña.'],
  de: ['Skynex hat die Kontrolle', 'Übernehmen', 'Stoppen', 'An Skynex zurückgeben', 'Du hast die Kontrolle', 'Im Web unterwegs', 'Wartet auf dich', 'Du hast den Browser übernommen. Skynex wartet und berührt diesen Tab nicht.'],
  fr: ['Skynex a le contrôle', 'Prendre le contrôle', 'Arrêter', 'Rendre à Skynex', 'Vous avez le contrôle', 'Navigation sur le Web', 'En attente de votre aide', 'Vous avez pris le contrôle du navigateur. Skynex attend sans toucher à cet onglet.'],
  nl: ['Skynex heeft de controle', 'Overnemen', 'Stoppen', 'Teruggeven aan Skynex', 'Jij hebt de controle', 'Op internet browsen', 'Wacht op jouw hulp', 'Je hebt de browser overgenomen. Skynex wacht en raakt dit tabblad niet aan.'],
  pl: ['Skynex ma kontrolę', 'Przejmij kontrolę', 'Zatrzymaj', 'Oddaj Skynex', 'Masz kontrolę', 'Przeglądanie internetu', 'Oczekiwanie na pomoc', 'Przejmujesz kontrolę nad przeglądarką. Skynex czeka i nie dotyka tej karty.'],
  'pt-BR': ['O Skynex está no controle', 'Assumir controle', 'Parar', 'Devolver ao Skynex', 'Você está no controle', 'Navegando na web', 'Aguardando sua ajuda', 'Você assumiu o controle do navegador. O Skynex espera sem tocar nesta aba.'],
  tr: ['Kontrol Skynex’te', 'Kontrolü al', 'Durdur', 'Skynex’e geri ver', 'Kontrol sende', 'Webde geziniyor', 'Yardımını bekliyor', 'Tarayıcının kontrolünü aldın. Skynex bu sekmeye dokunmadan bekliyor.'],
  uk: ['Skynex керує', 'Перехопити керування', 'Зупинити', 'Повернути Skynex', 'Ви керуєте', 'Перегляд вебу', 'Очікує на вашу допомогу', 'Ви взяли керування браузером. Skynex чекає, не торкаючись цієї вкладки.'],
  ar: ['Skynex يتحكم', 'تولّي التحكم', 'إيقاف', 'إعادة التحكم إلى Skynex', 'أنت تتحكم', 'تصفح الويب', 'بانتظار مساعدتك', 'توليت التحكم في المتصفح. ينتظر Skynex دون لمس علامة التبويب هذه.'],
  he: ['Skynex שולט', 'קבלת שליטה', 'עצירה', 'החזרה ל-Skynex', 'השליטה בידיך', 'גלישה באינטרנט', 'ממתין לעזרתך', 'קיבלת שליטה בדפדפן. Skynex ממתין בלי לגעת בכרטיסייה הזו.'],
  ja: ['Skynexが操作中', '操作を引き継ぐ', '停止', 'Skynexに戻す', 'あなたが操作中', 'ウェブを閲覧中', 'あなたの操作を待っています', 'ブラウザの操作を引き継ぎました。Skynexはこのタブを操作せずに待機します。'],
  ko: ['Skynex가 제어 중', '제어하기', '중지', 'Skynex에 돌려주기', '사용자가 제어 중', '웹 탐색 중', '도움을 기다리는 중', '브라우저 제어권을 가져왔습니다. Skynex는 이 탭을 건드리지 않고 기다립니다.'],
  'zh-CN': ['Skynex 正在控制', '接管', '停止', '交还给 Skynex', '你正在控制', '正在浏览网页', '等待你的帮助', '你已接管浏览器。Skynex 会等待，不会操作此标签页。'],
  'zh-TW': ['Skynex 正在控制', '接管', '停止', '交還給 Skynex', '你正在控制', '正在瀏覽網頁', '等待你的協助', '你已接管瀏覽器。Skynex 會等待，不會操作此分頁。'],
} as const;

export const browserAgentMessages = (locale: keyof typeof browserAgentI18n) => {
  const [control, takeOver, stop, returnToAI, human, browsing, waiting, humanNote] = browserAgentI18n[locale];
  return {
    'browser.agent.control': control,
    'browser.agent.takeOver': takeOver,
    'browser.agent.stop': stop,
    'browser.agent.return': returnToAI,
    'browser.agent.human': human,
    'browser.agent.browsing': browsing,
    'browser.agent.waiting': waiting,
    'browser.agent.humanNote': humanNote,
  };
};
