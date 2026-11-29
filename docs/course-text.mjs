import {t as locText} from './i18n.mjs';
const guides = {
  silbergrat: {
    name: 'Silbergrat', place: locText("Offenes Alpental"), kind: locText("Fiktive Landschaft"),
    brief: locText("Folge dem offenen Alpental. Richte dich früh auf das nächste Tor aus."),
    line: locText("Vom Start am Grat führt die Torlinie hinunter ins offene Tal. Der Fluss zeigt dir schon von weitem, wohin sich das Tal dreht."),
    tip: locText("Halte die Arme zunächst gleich hoch. Blick durch die nächste Toröffnung und leite die Kurve mit einer kleinen Bewegung ein."),
    origin: locText("Das Alpental, der Fluss und die Torlinie wurden für Gratflug entworfen."),
    caption: locText("Die Übersicht zeigt Start, Ziel und die elf Tore entlang des Tals."),
    page: 'kursinfo.html?kurs=silbergrat', credit: ''
  },
  feuerschlund: {
    name: 'Feuerschlund', place: locText("Basaltschlucht am Kraterrand"), kind: locText("Fiktive Landschaft"),
    brief: locText("Flieg vom Kraterrand in die Basaltschlucht. Triff die Öffnungen unter beiden Felsbögen auf dem Weg zum Lavasee."),
    line: locText("Vom Kraterrand geht es über den Lavastrom in die Schlucht. Zwei Felsbögen begrenzen die Durchflughöhe, danach öffnet sich das Becken am Lavasee."),
    tip: locText("Such die helle Öffnung unter dem nächsten Bogen. Richte dich schon vor der Engstelle darauf aus."),
    origin: locText("Krater, Basaltbögen und Lavastrom wurden für Gratflug modelliert. Die Bogenöffnungen gehören zum befliegbaren Spielgelände."),
    caption: locText("Die Streckenskizze markiert die zwei Felsbögen auf dem Weg vom Kraterrand zum Lavasee."),
    page: 'kursinfo.html?kurs=feuerschlund', credit: ''
  },
  muerrenfluh: {
    name: 'Mürrenfluh', place: locText("Mürren · Berner Oberland"), kind: locText("Reales Gelände"),
    brief: locText("Flieg von Mürren über die Felskante. Unter dir öffnet sich das Lauterbrunnental, das Ziel liegt über Stechelberg."),
    line: locText("Vom Hang bei Mürren führt die Linie über die Felskante ins Lauterbrunnental. Die Tore folgen der Richtung der Seilbahntrasse nach Stechelberg."),
    tip: locText("Schau über die Kante ins Tal. Richte dich auf das erste tiefer liegende Tor aus, sobald du es sehen kannst."),
    origin: locText("Das Gelände basiert auf Höhendaten von swisstopo. Die Seilbahntrasse des Bundesamts für Verkehr gibt die Richtung vor. Fluglinie und Tore sind für das Spiel gesetzt."),
    caption: locText("Das Höhenprofil zeigt, wie sich Gelände und Spiellinie an der Kante zwischen Mürren und Stechelberg trennen."),
    page: 'streckendaten.html', credit: '© swisstopo · BAV'
  },
  viamala: {
    name: 'Viamala', place: locText("Hinterrhein · Graubünden"), kind: locText("Reales Gelände"),
    brief: locText("Folge dem Hinterrhein tief durch die Schlucht. Richte dich vor jeder Engstelle auf die nächste Kurve aus."),
    line: locText("Die Torlinie folgt dem Hinterrhein zwischen den Felswänden. In den engen Wechselkurven verschwindet der nächste Abschnitt kurz hinter der Wand."),
    tip: locText("Schau vor der Kurve zur nächsten Öffnung. Öffne die Arme früh, wenn du für die Engstelle Tempo herausnehmen möchtest."),
    origin: locText("Gelände und Flussverlauf stammen aus Daten von swisstopo. Die Tore sind für das Spiel gesetzt. Eine Höhenhilfe ermöglicht den langen Flug über dem schwach abfallenden Fluss."),
    caption: locText("Draufsicht und Querschnitt zeigen den Flussbogen und den verfügbaren Platz zwischen den Felswänden."),
    page: 'viamala.html', credit: '© swisstopo',
    modeHint: locText("Die Kurvenbremse greift schwächer ein. Regle dein Tempo vor der Engstelle mit den Armen.")
  },
  caille: {
    name: 'Ponts de la Caille', place: locText("Usses-Schlucht · Haute-Savoie"), kind: locText("Reales Gelände"),
    brief: locText("Unterfliege zuerst den Betonbogen der Pont Caquot, dann die Hängebrücke Charles-Albert. Am Zielring öffnet sich der Schirm. Du fliegst ohne Höhenhilfe."),
    line: locText("Die Torlinie führt vom virtuellen Luftstart in die Schlucht der Usses. Für die Doppelpassage zählen beide Brückenöffnungen in Flugrichtung."),
    tip: locText("Suche schon beim Einflug die Öffnung hinter der ersten Brücke. Kleine Korrekturen halten die zweite Durchfahrt im Blick."),
    origin: locText("Gelände, Luftbild und Brückenachsen stammen vom französischen IGN. Die Formen der Brücken sind für das Spiel rekonstruiert. Luftstart, Tore und Landefeld gehören zum Spielflug."),
    caption: locText("Die Markierungen zeigen, wo die Fluglinie unter den Brücken verläuft. Am Regler kannst du den Abstand zum Gelände ablesen."),
    reliefCredit: locText("Das französische IGN liefert das Geländemodell der Usses-Schlucht."),
    page: 'caille.html', credit: '© IGN'
  },
  oeschinensee: {
    name:'Oeschinensee', place:locText("Kandersteg · Berner Oberland"), kind:locText("Reales Gelände"),
    brief:locText("Zieh in einem weiten Bogen über den Oeschinensee. Der Zielring öffnet den Schirm vor der Wiese am Westufer."),
    line:locText("Vom virtuellen Luftstart über Oberbärgli führt die Außenlinie in einem weiten Bogen über den See."),
    tip:locText("Lenke am Start nach links zum See. Verfehlst du den Zielring in geringer Höhe, zieh den Schirm. Ziele auf den hellen Kreis zwischen den beiden orange-weißen Flaggen am Westufer."),
    origin:locText("swissALTI³D und SWISSIMAGE von swisstopo liefern Gelände und Luftbild. Luftstart, Torlinie und Landezone wurden für Gratflug gewählt."),
    caption:locText("Das Profil zeigt die Fluglinie und das Gelände entlang des geflogenen Bogens."),
    reliefCredit:locText("Das Höhenmodell und das Luftbild des Oeschinensees stammen von swisstopo."),
    page:'oeschinensee.html', credit:'© swisstopo'
  },
  etretat: {
    name:'Étretat', place:locText("Alabasterküste · Normandie"), kind:locText("Reales Gelände"),
    brief:locText("Fliege auf der Seeseite an der Aiguille vorbei. Der Zielring öffnet den Schirm für die Landung am Kiesstrand."),
    line:locText("Die Außenlinie beginnt auf 214 m IGN69. Sie führt seeseitig an der Kreidenadel vorbei in die Bucht von Étretat."),
    tip:locText("Halte die Aiguille rechts. Dosiere die Kurve erst hinter der Nadel. Nach dem Zielring steuerst du auf den hellen Landekreis am Kiesstrand zu."),
    origin:locText("Das Küstenrelief stammt aus dem LiDAR von DYNALIT und M2C und wurde mit IGN-Höhen abgeglichen. Das Orthofoto liefert das IGN. Der feste Spielwasserstand folgt Shom RAM."),
    caption:locText("Das Profil folgt der Außenlinie. Die Aiguille steht seitlich neben der Flugbahn und liegt daher außerhalb des Profils."),
    reliefCredit:locText("Das LiDAR-Relief stammt von DYNALIT und M2C. Der Höhenabgleich und das Orthofoto nutzen IGN-Daten."),
    page:'etretat.html', credit:'DYNALIT / M2C · © IGN · Shom'
  },
  'big-bend': {
    name:'Big Bend', place:'Zion Canyon · Utah', kind:locText("Reales Gelände"),
    brief:locText("Folge der Sandsteinwand und schwenke links über den Virgin River. Der Zielring öffnet den Schirm vor der Kiesbank."),
    line:locText("Vom virtuellen Luftstart führt die Wandlinie südwärts und dann links in den offenen Flussbogen."),
    tip:locText("Halte den Sandstein rechts. Blicke vor der Kurve links in die Öffnung über dem Fluss. Steuere am Schirm auf den hellen Kreis auf der Kiesbank zu."),
    origin:locText("Das Bodenmodell stammt vom USGS. Das USDA-Luftbild zeigt den Talboden und die Wassergrenze am 5. Juli 2024."),
    caption:locText("Das Höhenprofil folgt dem geflogenen Bogen und zeigt das Gelände direkt unter der Fluglinie."),
    page:'big-bend.html', credit:'USGS 3DEP · USDA NAIP'
  },
  ruinaulta: {
    name: 'Ruinaulta', place: locText("Rheinbogen bei Conn · Graubünden"), kind: locText("Reales Gelände"),
    brief: locText("Folge dem Vorderrhein über die Isla-Bella-Brücke. An fünf Doppeltoren zählt jeweils eine Öffnung: innen über Kies oder außen am Fels."),
    line: locText("Die Fluglinie folgt den Schleifen des Vorderrheins bei Conn und quert die Isla-Bella-Brücke. An fünf Stationen teilt sich die Linie in zwei Toröffnungen."),
    tip: locText("Wähle vor dem Bogen eine Seite: innen über der Kiesbank oder außen an der Felswand. Beide Öffnungen zählen gleich viel."),
    origin: locText("Höhendaten und Luftbild von swisstopo bilden die Rheinschlucht ab. Brückenüberflug, Fluglinie und Torvarianten wurden für das Spiel gestaltet."),
    caption: locText("Auf dem Luftbild siehst du die Rheinbögen, die Brückenquerung und die beiden wählbaren Linien."),
    page: 'ruinaulta.html', credit: '© swisstopo'
  }
};

export function guideFor(id) { return guides[id]; }

export function courseHeading(id) {
  const guide = guideFor(id);
  return {id, name: guide.name, description: guide.brief};
}
