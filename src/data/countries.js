/*
 * Canonical country/territory names used by X's "Account based in" field.
 * Format: Name|ISO2|Continent|Aliases (semicolon separated)
 * Matching is exact after accent/case/punctuation normalisation, so this is a
 * dictionary, not a guesser. Add aliases here when X changes a spelling.
 */
(() => {
  const RAW = `
Afghanistan|AF|AS|
Åland Islands|AX|EU|Aland Islands
Albania|AL|EU|
Algeria|DZ|AF|
American Samoa|AS|OC|
Andorra|AD|EU|
Angola|AO|AF|
Anguilla|AI|NA|
Antarctica|AQ|AN|
Antigua and Barbuda|AG|NA|Antigua
Argentina|AR|SA|
Armenia|AM|AS|
Aruba|AW|NA|
Australia|AU|OC|
Austria|AT|EU|
Azerbaijan|AZ|AS|
Bahamas|BS|NA|The Bahamas
Bahrain|BH|AS|
Bangladesh|BD|AS|
Barbados|BB|NA|
Belarus|BY|EU|Byelorussia
Belgium|BE|EU|
Belize|BZ|NA|
Benin|BJ|AF|
Bermuda|BM|NA|
Bhutan|BT|AS|
Bolivia|BO|SA|Bolivia (Plurinational State of)
Bonaire|BQ|NA|Bonaire, Sint Eustatius and Saba
Bosnia and Herzegovina|BA|EU|Bosnia
Botswana|BW|AF|
Bouvet Island|BV|AN|
Brazil|BR|SA|Brasil
British Indian Ocean Territory|IO|AS|
British Virgin Islands|VG|NA|
Brunei|BN|AS|Brunei Darussalam
Bulgaria|BG|EU|
Burkina Faso|BF|AF|
Burundi|BI|AF|
Cabo Verde|CV|AF|Cape Verde
Cambodia|KH|AS|
Cameroon|CM|AF|
Canada|CA|NA|
Cayman Islands|KY|NA|
Central African Republic|CF|AF|CAR
Chad|TD|AF|
Chile|CL|SA|
China|CN|AS|People's Republic of China;PRC;Mainland China
Christmas Island|CX|AS|
Cocos (Keeling) Islands|CC|AS|Cocos Islands
Colombia|CO|SA|
Comoros|KM|AF|
Congo|CG|AF|Republic of the Congo;Congo-Brazzaville
Cook Islands|CK|OC|
Costa Rica|CR|NA|
Côte d'Ivoire|CI|AF|Ivory Coast;Cote d'Ivoire
Croatia|HR|EU|
Cuba|CU|NA|
Curaçao|CW|NA|Curacao
Cyprus|CY|AS|
Czechia|CZ|EU|Czech Republic
DR Congo|CD|AF|Democratic Republic of the Congo;DRC;Congo-Kinshasa;Zaire
Denmark|DK|EU|
Djibouti|DJ|AF|
Dominica|DM|NA|
Dominican Republic|DO|NA|
Ecuador|EC|SA|
Egypt|EG|AF|
El Salvador|SV|NA|
Equatorial Guinea|GQ|AF|
Eritrea|ER|AF|
Estonia|EE|EU|
Eswatini|SZ|AF|Swaziland
Ethiopia|ET|AF|
Falkland Islands|FK|SA|Falkland Islands (Malvinas)
Faroe Islands|FO|EU|
Fiji|FJ|OC|
Finland|FI|EU|
France|FR|EU|
French Guiana|GF|SA|
French Polynesia|PF|OC|
French Southern Territories|TF|AN|
Gabon|GA|AF|
Gambia|GM|AF|The Gambia
Georgia|GE|AS|
Germany|DE|EU|
Ghana|GH|AF|
Gibraltar|GI|EU|
Greece|GR|EU|
Greenland|GL|NA|
Grenada|GD|NA|
Guadeloupe|GP|NA|
Guam|GU|OC|
Guatemala|GT|NA|
Guernsey|GG|EU|
Guinea|GN|AF|
Guinea-Bissau|GW|AF|
Guyana|GY|SA|
Haiti|HT|NA|
Heard Island and McDonald Islands|HM|AN|
Honduras|HN|NA|
Hong Kong|HK|AS|Hong Kong SAR;Hong Kong Special Administrative Region
Hungary|HU|EU|
Iceland|IS|EU|
India|IN|AS|
Indonesia|ID|AS|
Iran|IR|AS|Iran (Islamic Republic of)
Iraq|IQ|AS|
Ireland|IE|EU|Republic of Ireland
Isle of Man|IM|EU|
Israel|IL|AS|
Italy|IT|EU|
Jamaica|JM|NA|
Japan|JP|AS|
Jersey|JE|EU|
Jordan|JO|AS|
Kazakhstan|KZ|AS|
Kenya|KE|AF|
Kiribati|KI|OC|
Kosovo|XK|EU|
Kuwait|KW|AS|
Kyrgyzstan|KG|AS|Kyrgyz Republic
Laos|LA|AS|Lao People's Democratic Republic
Latvia|LV|EU|
Lebanon|LB|AS|
Lesotho|LS|AF|
Liberia|LR|AF|
Libya|LY|AF|
Liechtenstein|LI|EU|
Lithuania|LT|EU|
Luxembourg|LU|EU|
Macau|MO|AS|Macao;Macau SAR;Macao SAR
Madagascar|MG|AF|
Malawi|MW|AF|
Malaysia|MY|AS|
Maldives|MV|AS|
Mali|ML|AF|
Malta|MT|EU|
Marshall Islands|MH|OC|
Martinique|MQ|NA|
Mauritania|MR|AF|
Mauritius|MU|AF|
Mayotte|YT|AF|
Mexico|MX|NA|
Micronesia|FM|OC|Federated States of Micronesia
Moldova|MD|EU|Republic of Moldova
Monaco|MC|EU|
Mongolia|MN|AS|
Montenegro|ME|EU|
Montserrat|MS|NA|
Morocco|MA|AF|
Mozambique|MZ|AF|
Myanmar|MM|AS|Burma
Namibia|NA|AF|
Nauru|NR|OC|
Nepal|NP|AS|
Netherlands|NL|EU|The Netherlands;Holland
New Caledonia|NC|OC|
New Zealand|NZ|OC|Aotearoa
Nicaragua|NI|NA|
Niger|NE|AF|
Nigeria|NG|AF|
Niue|NU|OC|
Norfolk Island|NF|OC|
North Korea|KP|AS|DPRK;Democratic People's Republic of Korea
North Macedonia|MK|EU|Macedonia
Northern Mariana Islands|MP|OC|
Norway|NO|EU|
Oman|OM|AS|
Pakistan|PK|AS|
Palau|PW|OC|
Palestine|PS|AS|State of Palestine;Palestinian Territories
Panama|PA|NA|
Papua New Guinea|PG|OC|
Paraguay|PY|SA|
Peru|PE|SA|
Philippines|PH|AS|
Pitcairn|PN|OC|Pitcairn Islands
Poland|PL|EU|
Portugal|PT|EU|
Puerto Rico|PR|NA|
Qatar|QA|AS|
Réunion|RE|AF|Reunion
Romania|RO|EU|
Russia|RU|EU|Russian Federation
Rwanda|RW|AF|
Saint Barthélemy|BL|NA|Saint Barthelemy
Saint Helena|SH|AF|Saint Helena, Ascension and Tristan da Cunha
Saint Kitts and Nevis|KN|NA|Saint Kitts
Saint Lucia|LC|NA|
Saint Martin|MF|NA|Saint Martin (French part)
Saint Pierre and Miquelon|PM|NA|
Saint Vincent and the Grenadines|VC|NA|Saint Vincent
Samoa|WS|OC|
San Marino|SM|EU|
São Tomé and Príncipe|ST|AF|Sao Tome and Principe;Sao Tome
Saudi Arabia|SA|AS|KSA
Senegal|SN|AF|
Serbia|RS|EU|
Seychelles|SC|AF|
Sierra Leone|SL|AF|
Singapore|SG|AS|
Sint Maarten|SX|NA|Sint Maarten (Dutch part)
Slovakia|SK|EU|
Slovenia|SI|EU|
Solomon Islands|SB|OC|
Somalia|SO|AF|
South Africa|ZA|AF|RSA
South Georgia and the South Sandwich Islands|GS|SA|South Georgia
South Korea|KR|AS|Korea;Republic of Korea
South Sudan|SS|AF|
Spain|ES|EU|
Sri Lanka|LK|AS|Ceylon
Sudan|SD|AF|
Suriname|SR|SA|
Svalbard|SJ|EU|Svalbard and Jan Mayen
Sweden|SE|EU|
Switzerland|CH|EU|
Syria|SY|AS|Syrian Arab Republic
Taiwan|TW|AS|
Tajikistan|TJ|AS|
Tanzania|TZ|AF|United Republic of Tanzania
Thailand|TH|AS|
Timor-Leste|TL|AS|East Timor
Togo|TG|AF|
Tokelau|TK|OC|
Tonga|TO|OC|
Trinidad and Tobago|TT|NA|Trinidad
Tunisia|TN|AF|
Turkey|TR|AS|Türkiye;Turkiye
Turkmenistan|TM|AS|
Turks and Caicos Islands|TC|NA|
Tuvalu|TV|OC|
Uganda|UG|AF|
Ukraine|UA|EU|
United Arab Emirates|AE|AS|UAE;U.A.E.
United Kingdom|GB|EU|UK;U.K.;Great Britain;Britain;England;Scotland;Wales;Northern Ireland
United States|US|NA|USA;US;U.S.;U.S.A.;United States of America
United States Minor Outlying Islands|UM|OC|
Uruguay|UY|SA|
US Virgin Islands|VI|NA|U.S. Virgin Islands;United States Virgin Islands
Uzbekistan|UZ|AS|
Vanuatu|VU|OC|
Vatican City|VA|EU|Holy See
Venezuela|VE|SA|Venezuela (Bolivarian Republic of)
Vietnam|VN|AS|Viet Nam
Wallis and Futuna|WF|OC|Wallis and Futuna Islands
Western Sahara|EH|AF|
Yemen|YE|AS|
Zambia|ZM|AF|
Zimbabwe|ZW|AF|
`;

  const countries = RAW.trim().split("\n").map(line => {
    const [name, cc, cont, aliases] = line.split("|");
    return {
      name: name.trim(),
      cc: cc.trim().toUpperCase(),
      cont: cont.trim(),
      aliases: aliases ? aliases.split(";").map(s => s.trim()).filter(Boolean) : []
    };
  });

  globalThis.XRG_COUNTRIES = countries;
})();
