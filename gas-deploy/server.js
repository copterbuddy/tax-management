var __GasBackend = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	//#region \0@oxc-project+runtime@0.139.0/helpers/esm/typeof.js
	function _typeof(o) {
		"@babel/helpers - typeof";
		return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
			return typeof o;
		} : function(o) {
			return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
		}, _typeof(o);
	}
	//#endregion
	//#region \0@oxc-project+runtime@0.139.0/helpers/esm/toPrimitive.js
	function toPrimitive(t, r) {
		if ("object" != _typeof(t) || !t) return t;
		var e = t[Symbol.toPrimitive];
		if (void 0 !== e) {
			var i = e.call(t, r || "default");
			if ("object" != _typeof(i)) return i;
			throw new TypeError("@@toPrimitive must return a primitive value.");
		}
		return ("string" === r ? String : Number)(t);
	}
	//#endregion
	//#region \0@oxc-project+runtime@0.139.0/helpers/esm/toPropertyKey.js
	function toPropertyKey(t) {
		var i = toPrimitive(t, "string");
		return "symbol" == _typeof(i) ? i : i + "";
	}
	//#endregion
	//#region \0@oxc-project+runtime@0.139.0/helpers/esm/defineProperty.js
	function _defineProperty(e, r, t) {
		return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
			value: t,
			enumerable: !0,
			configurable: !0,
			writable: !0
		}) : e[r] = t, e;
	}
	//#endregion
	//#region gas-backend/src/crypto.ts
	var PBKDF2_ITERATIONS = 1e4;
	function utf8ToBytes(str) {
		const bytes = [];
		for (let i = 0; i < str.length; i++) {
			let codePoint = str.charCodeAt(i);
			if (codePoint >= 55296 && codePoint <= 56319 && i + 1 < str.length) {
				const next = str.charCodeAt(i + 1);
				if (next >= 56320 && next <= 57343) {
					codePoint = (codePoint - 55296 << 10) + (next - 56320) + 65536;
					i += 1;
				}
			}
			if (codePoint < 128) bytes.push(codePoint);
			else if (codePoint < 2048) bytes.push(192 | codePoint >> 6, 128 | codePoint & 63);
			else if (codePoint < 65536) bytes.push(224 | codePoint >> 12, 128 | codePoint >> 6 & 63, 128 | codePoint & 63);
			else bytes.push(240 | codePoint >> 18, 128 | codePoint >> 12 & 63, 128 | codePoint >> 6 & 63, 128 | codePoint & 63);
		}
		return Uint8Array.from(bytes);
	}
	function bytesToHex(bytes) {
		let hex = "";
		for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
		return hex;
	}
	function hexToBytes(hex) {
		const clean = hex.trim();
		if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) throw new Error("Invalid hex string");
		const out = new Uint8Array(clean.length / 2);
		for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
		return out;
	}
	var SHA256_K = new Uint32Array([
		1116352408,
		1899447441,
		3049323471,
		3921009573,
		961987163,
		1508970993,
		2453635748,
		2870763221,
		3624381080,
		310598401,
		607225278,
		1426881987,
		1925078388,
		2162078206,
		2614888103,
		3248222580,
		3835390401,
		4022224774,
		264347078,
		604807628,
		770255983,
		1249150122,
		1555081692,
		1996064986,
		2554220882,
		2821834349,
		2952996808,
		3210313671,
		3336571891,
		3584528711,
		113926993,
		338241895,
		666307205,
		773529912,
		1294757372,
		1396182291,
		1695183700,
		1986661051,
		2177026350,
		2456956037,
		2730485921,
		2820302411,
		3259730800,
		3345764771,
		3516065817,
		3600352804,
		4094571909,
		275423344,
		430227734,
		506948616,
		659060556,
		883997877,
		958139571,
		1322822218,
		1537002063,
		1747873779,
		1955562222,
		2024104815,
		2227730452,
		2361852424,
		2428436474,
		2756734187,
		3204031479,
		3329325298
	]);
	function pureSha256(data) {
		const len = data.length;
		const bitLenHi = Math.floor(len / 536870912);
		const bitLenLo = len << 3 >>> 0;
		const paddedLen = Math.ceil((len + 9) / 64) * 64;
		const padded = new Uint8Array(paddedLen);
		padded.set(data, 0);
		padded[len] = 128;
		const view = new DataView(padded.buffer);
		view.setUint32(paddedLen - 8, bitLenHi, false);
		view.setUint32(paddedLen - 4, bitLenLo, false);
		let h0 = 1779033703;
		let h1 = 3144134277;
		let h2 = 1013904242;
		let h3 = 2773480762;
		let h4 = 1359893119;
		let h5 = 2600822924;
		let h6 = 528734635;
		let h7 = 1541459225;
		const w = /* @__PURE__ */ new Uint32Array(64);
		for (let offset = 0; offset < paddedLen; offset += 64) {
			for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
			for (let i = 16; i < 64; i++) {
				const w15 = w[i - 15];
				const s0 = (w15 >>> 7 | w15 << 25) ^ (w15 >>> 18 | w15 << 14) ^ w15 >>> 3;
				const w2 = w[i - 2];
				const s1 = (w2 >>> 17 | w2 << 15) ^ (w2 >>> 19 | w2 << 13) ^ w2 >>> 10;
				w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
			}
			let a = h0;
			let b = h1;
			let c = h2;
			let d = h3;
			let e = h4;
			let f = h5;
			let g = h6;
			let h = h7;
			for (let i = 0; i < 64; i++) {
				const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
				const ch = e & f ^ ~e & g;
				const temp1 = h + S1 + ch + SHA256_K[i] + w[i] >>> 0;
				const temp2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) >>> 0;
				h = g;
				g = f;
				f = e;
				e = d + temp1 >>> 0;
				d = c;
				c = b;
				b = a;
				a = temp1 + temp2 >>> 0;
			}
			h0 = h0 + a >>> 0;
			h1 = h1 + b >>> 0;
			h2 = h2 + c >>> 0;
			h3 = h3 + d >>> 0;
			h4 = h4 + e >>> 0;
			h5 = h5 + f >>> 0;
			h6 = h6 + g >>> 0;
			h7 = h7 + h >>> 0;
		}
		const out = /* @__PURE__ */ new Uint8Array(32);
		const outView = new DataView(out.buffer);
		outView.setUint32(0, h0, false);
		outView.setUint32(4, h1, false);
		outView.setUint32(8, h2, false);
		outView.setUint32(12, h3, false);
		outView.setUint32(16, h4, false);
		outView.setUint32(20, h5, false);
		outView.setUint32(24, h6, false);
		outView.setUint32(28, h7, false);
		return out;
	}
	function pureHmacSha256(key, message) {
		const blockSize = 64;
		const keyBlock = new Uint8Array(blockSize);
		if (key.length > blockSize) keyBlock.set(pureSha256(key), 0);
		else keyBlock.set(key, 0);
		const inner = new Uint8Array(blockSize + message.length);
		const outer = /* @__PURE__ */ new Uint8Array(96);
		for (let i = 0; i < blockSize; i++) {
			inner[i] = keyBlock[i] ^ 54;
			outer[i] = keyBlock[i] ^ 92;
		}
		inner.set(message, blockSize);
		outer.set(pureSha256(inner), blockSize);
		return pureSha256(outer);
	}
	var GasCryptoProvider = class {
		sha256(data) {
			return pureSha256(data);
		}
		hmacSha256(key, message) {
			return pureHmacSha256(key, message);
		}
		randomBytes(length) {
			const out = new Uint8Array(length);
			let offset = 0;
			let counter = 0;
			while (offset < length) {
				const seed = `${Utilities.getUuid()}:${Utilities.getUuid()}:${Date.now()}:${counter++}`;
				const block = this.sha256(utf8ToBytes(seed));
				const copyLen = Math.min(block.length, length - offset);
				out.set(block.subarray(0, copyLen), offset);
				offset += copyLen;
			}
			return out;
		}
		randomUuid() {
			return Utilities.getUuid();
		}
	};
	function pbkdf2Sha256(provider, password, salt, iterations = PBKDF2_ITERATIONS, keyLength = 32) {
		if (!Number.isInteger(iterations) || iterations < 1) throw new Error("PBKDF2 iterations must be a positive integer");
		if (!Number.isInteger(keyLength) || keyLength < 1) throw new Error("PBKDF2 keyLength must be a positive integer");
		const passwordBytes = typeof password === "string" ? utf8ToBytes(password) : password;
		const hLen = 32;
		const blockCount = Math.ceil(keyLength / hLen);
		const derived = new Uint8Array(blockCount * hLen);
		const saltWithCounter = new Uint8Array(salt.length + 4);
		saltWithCounter.set(salt, 0);
		for (let block = 1; block <= blockCount; block++) {
			saltWithCounter[salt.length] = block >>> 24 & 255;
			saltWithCounter[salt.length + 1] = block >>> 16 & 255;
			saltWithCounter[salt.length + 2] = block >>> 8 & 255;
			saltWithCounter[salt.length + 3] = block & 255;
			let u = provider.hmacSha256(passwordBytes, saltWithCounter);
			const t = new Uint8Array(u);
			for (let iter = 2; iter <= iterations; iter++) {
				u = provider.hmacSha256(passwordBytes, u);
				for (let k = 0; k < hLen; k++) t[k] ^= u[k];
			}
			derived.set(t, (block - 1) * hLen);
		}
		return derived.subarray(0, keyLength);
	}
	function constantTimeEqual(a, b) {
		const bytesA = typeof a === "string" ? utf8ToBytes(a) : a;
		const bytesB = typeof b === "string" ? utf8ToBytes(b) : b;
		let diff = bytesA.length ^ bytesB.length;
		const maxLen = Math.max(bytesA.length, bytesB.length);
		for (let i = 0; i < maxLen; i++) {
			const va = i < bytesA.length ? bytesA[i] : 0;
			const vb = i < bytesB.length ? bytesB[i] : 0;
			diff |= va ^ vb;
		}
		return diff === 0;
	}
	function generateSalt(provider) {
		return bytesToHex(provider.randomBytes(16));
	}
	function generateSessionToken(provider) {
		return bytesToHex(provider.randomBytes(32));
	}
	function hashToken(provider, token) {
		return bytesToHex(provider.sha256(utf8ToBytes(token)));
	}
	function hashPassword(provider, password, saltHex, iterations = PBKDF2_ITERATIONS) {
		const salt = saltHex ?? generateSalt(provider);
		return {
			hash: bytesToHex(pbkdf2Sha256(provider, password, hexToBytes(salt), iterations)),
			salt
		};
	}
	function verifyPassword(provider, password, saltHex, expectedHashHex, iterations = PBKDF2_ITERATIONS) {
		if (!saltHex || !expectedHashHex) return false;
		try {
			return constantTimeEqual(bytesToHex(pbkdf2Sha256(provider, password, hexToBytes(saltHex), iterations)), expectedHashHex);
		} catch {
			return false;
		}
	}
	//#endregion
	//#region gas-backend/src/schema.ts
	var SHEET_NAMES = {
		USERS: "users",
		SESSIONS: "sessions",
		TRADES: "trades",
		REMITTANCES: "remittances",
		SALE_METADATA: "sale_metadata",
		DIVIDENDS: "dividends",
		DIVIDEND_REMITS: "dividend_remits",
		YEAR_LOCKS: "year_locks"
	};
	var SHEET_SCHEMAS = {
		[SHEET_NAMES.USERS]: {
			name: SHEET_NAMES.USERS,
			headers: [
				"user_id",
				"email",
				"display_name",
				"password_hash",
				"password_salt",
				"role",
				"status",
				"created_at",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				4,
				5,
				8,
				9
			]
		},
		[SHEET_NAMES.SESSIONS]: {
			name: SHEET_NAMES.SESSIONS,
			headers: [
				"token_hash",
				"user_id",
				"expires_at",
				"revoked",
				"created_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				5
			]
		},
		[SHEET_NAMES.TRADES]: {
			name: SHEET_NAMES.TRADES,
			headers: [
				"id",
				"user_id",
				"date",
				"symbol",
				"type",
				"provider",
				"quantity",
				"price_usd",
				"gross_amount_usd",
				"commission_usd",
				"exchange_fee_usd",
				"taf_fee_usd",
				"commission_rebate_usd",
				"vat_usd",
				"notes",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				4,
				16
			]
		},
		[SHEET_NAMES.REMITTANCES]: {
			name: SHEET_NAMES.REMITTANCES,
			headers: [
				"id",
				"user_id",
				"sell_trade_id",
				"amount_usd",
				"remit_date",
				"fx_rate_thb",
				"notes",
				"doc_ref",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				5,
				9
			]
		},
		[SHEET_NAMES.SALE_METADATA]: {
			name: SHEET_NAMES.SALE_METADATA,
			headers: [
				"sell_trade_id",
				"user_id",
				"reinvested_usd",
				"note",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				5
			]
		},
		[SHEET_NAMES.DIVIDENDS]: {
			name: SHEET_NAMES.DIVIDENDS,
			headers: [
				"id",
				"user_id",
				"date",
				"symbol",
				"country",
				"gross_amount_usd",
				"wht_rate",
				"wht_amount_usd",
				"net_amount_usd",
				"dividend_fx_rate",
				"notes",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				4,
				12
			]
		},
		[SHEET_NAMES.DIVIDEND_REMITS]: {
			name: SHEET_NAMES.DIVIDEND_REMITS,
			headers: [
				"id",
				"user_id",
				"dividend_id",
				"amount_usd",
				"remit_date",
				"remit_fx_rate",
				"notes",
				"doc_ref",
				"updated_at"
			],
			plainTextColumns: [
				1,
				2,
				3,
				5,
				9
			]
		},
		[SHEET_NAMES.YEAR_LOCKS]: {
			name: SHEET_NAMES.YEAR_LOCKS,
			headers: [
				"user_id",
				"tax_year",
				"locked_at",
				"figures_json"
			],
			plainTextColumns: [
				1,
				3,
				4
			]
		}
	};
	var ALL_SHEET_SCHEMAS = [
		SHEET_SCHEMAS[SHEET_NAMES.USERS],
		SHEET_SCHEMAS[SHEET_NAMES.SESSIONS],
		SHEET_SCHEMAS[SHEET_NAMES.TRADES],
		SHEET_SCHEMAS[SHEET_NAMES.REMITTANCES],
		SHEET_SCHEMAS[SHEET_NAMES.SALE_METADATA],
		SHEET_SCHEMAS[SHEET_NAMES.DIVIDENDS],
		SHEET_SCHEMAS[SHEET_NAMES.DIVIDEND_REMITS],
		SHEET_SCHEMAS[SHEET_NAMES.YEAR_LOCKS]
	];
	var DEFAULT_TIME_ZONE = "Asia/Bangkok";
	/**
	* Defensively normalize a Google Sheets cell into a YYYY-MM-DD date string.
	* Handles Date objects (auto-coerced by Sheets) using the spreadsheet timezone
	* to avoid UTC+7 off-by-one-day shifts, as well as ISO/slash date strings.
	*/
	function normalizeDateCell(value, timeZone = DEFAULT_TIME_ZONE) {
		if (value instanceof Date && !Number.isNaN(value.getTime())) {
			if (typeof Utilities !== "undefined" && typeof Utilities.formatDate === "function") return Utilities.formatDate(value, timeZone, "yyyy-MM-dd");
			const parts = new Intl.DateTimeFormat("en-US", {
				timeZone,
				year: "numeric",
				month: "2-digit",
				day: "2-digit"
			}).formatToParts(value);
			return `${parts.find((p) => p.type === "year")?.value ?? "1970"}-${parts.find((p) => p.type === "month")?.value ?? "01"}-${parts.find((p) => p.type === "day")?.value ?? "01"}`;
		}
		const raw = String(value ?? "").trim();
		if (!raw) return "";
		const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
		if (isoMatch) {
			const [, y, m, d] = isoMatch;
			return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
		}
		const parsed = new Date(raw);
		if (!Number.isNaN(parsed.getTime())) return normalizeDateCell(parsed, timeZone);
		return raw;
	}
	function normalizeTimestampCell(value) {
		if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
		return String(value ?? "").trim();
	}
	function normalizeStringCell(value) {
		if (value === null || value === void 0) return "";
		return String(value);
	}
	function normalizeOptionalStringCell(value) {
		if (value === null || value === void 0) return void 0;
		const s = String(value);
		return s.length > 0 ? s : void 0;
	}
	function normalizeNumberCell(value, fallback = 0) {
		if (typeof value === "number" && Number.isFinite(value)) return value;
		if (value === "" || value === null || value === void 0) return fallback;
		const n = Number(value);
		return Number.isFinite(n) ? n : fallback;
	}
	function normalizeOptionalNumberCell(value) {
		if (value === "" || value === null || value === void 0) return void 0;
		const n = typeof value === "number" ? value : Number(value);
		return Number.isFinite(n) ? n : void 0;
	}
	function normalizeBooleanCell(value) {
		if (typeof value === "boolean") return value;
		if (typeof value === "number") return value !== 0;
		const s = String(value ?? "").trim().toLowerCase();
		return s === "true" || s === "1" || s === "yes";
	}
	function serializeUserRow(user) {
		return [
			user.userId,
			user.email,
			user.displayName,
			user.passwordHash,
			user.passwordSalt,
			user.role,
			user.status,
			user.createdAt,
			user.updatedAt
		];
	}
	function deserializeUserRow(row) {
		const roleRaw = normalizeStringCell(row[5]).toUpperCase();
		const statusRaw = normalizeStringCell(row[6]).toUpperCase();
		return {
			userId: normalizeStringCell(row[0]),
			email: normalizeStringCell(row[1]).trim().toLowerCase(),
			displayName: normalizeStringCell(row[2]),
			passwordHash: normalizeStringCell(row[3]),
			passwordSalt: normalizeStringCell(row[4]),
			role: roleRaw === "ADMIN" ? "ADMIN" : "USER",
			status: statusRaw === "DISABLED" ? "DISABLED" : "ACTIVE",
			createdAt: normalizeTimestampCell(row[7]),
			updatedAt: normalizeTimestampCell(row[8])
		};
	}
	function serializeSessionRow(session) {
		return [
			session.tokenHash,
			session.userId,
			session.expiresAt,
			session.revoked,
			session.createdAt
		];
	}
	function deserializeSessionRow(row) {
		return {
			tokenHash: normalizeStringCell(row[0]),
			userId: normalizeStringCell(row[1]),
			expiresAt: normalizeTimestampCell(row[2]),
			revoked: normalizeBooleanCell(row[3]),
			createdAt: normalizeTimestampCell(row[4])
		};
	}
	function serializeTradeRow(userId, trade, updatedAt) {
		return [
			trade.id,
			userId,
			trade.date,
			trade.symbol,
			trade.type,
			trade.provider,
			trade.quantity,
			trade.priceUSD,
			trade.grossAmountUSD ?? "",
			trade.commissionUSD,
			trade.exchangeFeeUSD,
			trade.tafFeeUSD,
			trade.commissionRebateUSD,
			trade.vatUSD,
			trade.notes ?? "",
			updatedAt
		];
	}
	function deserializeTradeRow(row, timeZone = DEFAULT_TIME_ZONE) {
		const grossAmountUSD = normalizeOptionalNumberCell(row[8]);
		const notes = normalizeOptionalStringCell(row[14]);
		const trade = {
			id: normalizeStringCell(row[0]),
			date: normalizeDateCell(row[2], timeZone),
			symbol: normalizeStringCell(row[3]),
			type: normalizeStringCell(row[4]),
			provider: normalizeStringCell(row[5]),
			quantity: normalizeNumberCell(row[6]),
			priceUSD: normalizeNumberCell(row[7]),
			commissionUSD: normalizeNumberCell(row[9]),
			exchangeFeeUSD: normalizeNumberCell(row[10]),
			tafFeeUSD: normalizeNumberCell(row[11]),
			commissionRebateUSD: normalizeNumberCell(row[12]),
			vatUSD: normalizeNumberCell(row[13])
		};
		if (grossAmountUSD !== void 0) trade.grossAmountUSD = grossAmountUSD;
		if (notes !== void 0) trade.notes = notes;
		return {
			userId: normalizeStringCell(row[1]),
			trade,
			updatedAt: normalizeTimestampCell(row[15])
		};
	}
	function serializeRemittanceRow(userId, remittance, updatedAt) {
		return [
			remittance.id,
			userId,
			remittance.sellTradeId,
			remittance.amountUSD,
			remittance.remitDate,
			remittance.fxRateTHB,
			remittance.notes ?? "",
			remittance.docRef ?? "",
			updatedAt
		];
	}
	function deserializeRemittanceRow(row, timeZone = DEFAULT_TIME_ZONE) {
		const notes = normalizeOptionalStringCell(row[6]);
		const docRef = normalizeOptionalStringCell(row[7]);
		const remittance = {
			id: normalizeStringCell(row[0]),
			sellTradeId: normalizeStringCell(row[2]),
			amountUSD: normalizeNumberCell(row[3]),
			remitDate: normalizeDateCell(row[4], timeZone),
			fxRateTHB: normalizeNumberCell(row[5])
		};
		if (notes !== void 0) remittance.notes = notes;
		if (docRef !== void 0) remittance.docRef = docRef;
		return {
			userId: normalizeStringCell(row[1]),
			remittance,
			updatedAt: normalizeTimestampCell(row[8])
		};
	}
	function serializeSaleMetadataRow(userId, metadata, updatedAt) {
		return [
			metadata.sellTradeId,
			userId,
			metadata.reinvestedUSD ?? "",
			metadata.note ?? "",
			updatedAt
		];
	}
	function deserializeSaleMetadataRow(row) {
		const reinvestedUSD = normalizeOptionalNumberCell(row[2]);
		const note = normalizeOptionalStringCell(row[3]);
		const metadata = { sellTradeId: normalizeStringCell(row[0]) };
		if (reinvestedUSD !== void 0) metadata.reinvestedUSD = reinvestedUSD;
		if (note !== void 0) metadata.note = note;
		return {
			userId: normalizeStringCell(row[1]),
			metadata,
			updatedAt: normalizeTimestampCell(row[4])
		};
	}
	function serializeDividendRow(userId, dividend, updatedAt) {
		return [
			dividend.id,
			userId,
			dividend.date,
			dividend.symbol,
			dividend.country,
			dividend.grossAmountUSD,
			dividend.whtRate,
			dividend.whtAmountUSD,
			dividend.netAmountUSD,
			dividend.dividendFxRate,
			dividend.notes ?? "",
			updatedAt
		];
	}
	function deserializeDividendRow(row, timeZone = DEFAULT_TIME_ZONE) {
		const notes = normalizeOptionalStringCell(row[10]);
		const dividend = {
			id: normalizeStringCell(row[0]),
			date: normalizeDateCell(row[2], timeZone),
			symbol: normalizeStringCell(row[3]),
			country: normalizeStringCell(row[4]),
			grossAmountUSD: normalizeNumberCell(row[5]),
			whtRate: normalizeNumberCell(row[6]),
			whtAmountUSD: normalizeNumberCell(row[7]),
			netAmountUSD: normalizeNumberCell(row[8]),
			dividendFxRate: normalizeNumberCell(row[9])
		};
		if (notes !== void 0) dividend.notes = notes;
		return {
			userId: normalizeStringCell(row[1]),
			dividend,
			updatedAt: normalizeTimestampCell(row[11])
		};
	}
	function serializeDividendRemitRow(userId, remit, updatedAt) {
		return [
			remit.id,
			userId,
			remit.dividendId,
			remit.amountUSD,
			remit.remitDate,
			remit.remitFxRate,
			remit.notes ?? "",
			remit.docRef ?? "",
			updatedAt
		];
	}
	function deserializeDividendRemitRow(row, timeZone = DEFAULT_TIME_ZONE) {
		const notes = normalizeOptionalStringCell(row[6]);
		const docRef = normalizeOptionalStringCell(row[7]);
		const remit = {
			id: normalizeStringCell(row[0]),
			dividendId: normalizeStringCell(row[2]),
			amountUSD: normalizeNumberCell(row[3]),
			remitDate: normalizeDateCell(row[4], timeZone),
			remitFxRate: normalizeNumberCell(row[5])
		};
		if (notes !== void 0) remit.notes = notes;
		if (docRef !== void 0) remit.docRef = docRef;
		return {
			userId: normalizeStringCell(row[1]),
			remit,
			updatedAt: normalizeTimestampCell(row[8])
		};
	}
	function hydrateDividendRemittance(remit, parent) {
		const remitTHB = remit.amountUSD * remit.remitFxRate;
		const whtCreditTHB = parent.netAmountUSD > 0 ? remit.amountUSD / parent.netAmountUSD * parent.whtAmountUSD * remit.remitFxRate : 0;
		const result = {
			id: remit.id,
			dividendId: remit.dividendId,
			amountUSD: remit.amountUSD,
			remitDate: remit.remitDate,
			remitFxRate: remit.remitFxRate,
			remitTHB,
			reportableIncomeTHB: remitTHB,
			whtCreditTHB
		};
		if (remit.notes !== void 0) result.notes = remit.notes;
		if (remit.docRef !== void 0) result.docRef = remit.docRef;
		return result;
	}
	function hydrateDividendRecord(dividend, remits) {
		const hydratedRemits = remits.map((r) => hydrateDividendRemittance(r, dividend)).sort((a, b) => a.remitDate.localeCompare(b.remitDate));
		const totalRemittedUSD = hydratedRemits.reduce((sum, r) => sum + r.amountUSD, 0);
		const record = {
			id: dividend.id,
			date: dividend.date,
			symbol: dividend.symbol,
			country: dividend.country,
			grossAmountUSD: dividend.grossAmountUSD,
			whtRate: dividend.whtRate,
			whtAmountUSD: dividend.whtAmountUSD,
			netAmountUSD: dividend.netAmountUSD,
			dividendFxRate: dividend.dividendFxRate,
			grossAmountTHB: dividend.grossAmountUSD * dividend.dividendFxRate,
			whtAmountTHB: dividend.whtAmountUSD * dividend.dividendFxRate,
			netAmountTHB: dividend.netAmountUSD * dividend.dividendFxRate,
			totalRemittedUSD,
			remainingToRemitUSD: Math.max(0, dividend.netAmountUSD - totalRemittedUSD),
			remittances: hydratedRemits
		};
		if (dividend.notes !== void 0) record.notes = dividend.notes;
		return record;
	}
	function serializeYearLockRow(userId, taxYear, lock) {
		return [
			userId,
			taxYear,
			lock.lockedAt,
			JSON.stringify(lock.figures)
		];
	}
	function deserializeYearLockRow(row) {
		const figuresRaw = normalizeStringCell(row[3]);
		let figures;
		try {
			figures = JSON.parse(figuresRaw);
		} catch {
			figures = {
				year: normalizeNumberCell(row[1]),
				dividendGrossTHB: 0,
				dividendCreditTHB: 0,
				capitalGainTHB: 0,
				totalAssessableTHB: 0,
				remittedUSD: 0
			};
		}
		return {
			userId: normalizeStringCell(row[0]),
			taxYear: normalizeNumberCell(row[1]),
			lock: {
				lockedAt: normalizeTimestampCell(row[2]),
				figures
			}
		};
	}
	//#endregion
	//#region gas-backend/src/types.ts
	var ApiError = class extends Error {
		constructor(code, message, details) {
			super(message);
			_defineProperty(this, "code", void 0);
			_defineProperty(this, "details", void 0);
			this.name = "ApiError";
			this.code = code;
			this.details = details;
		}
	};
	//#endregion
	//#region gas-backend/src/authService.ts
	var SESSION_TTL_MS = 720 * 60 * 60 * 1e3;
	var SESSION_CACHE_TTL_SECONDS = 3600;
	var SESSION_CACHE_PREFIX = "session:";
	var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	function toAuthUser(record) {
		return {
			userId: record.userId,
			email: record.email,
			displayName: record.displayName,
			role: record.role
		};
	}
	function asRecord(value) {
		if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError("VALIDATION_ERROR", "Request payload must be an object");
		return value;
	}
	function normalizeAndValidateEmail(raw) {
		if (typeof raw !== "string") throw new ApiError("VALIDATION_ERROR", "Email is required", { field: "email" });
		const normalized = raw.trim().toLowerCase();
		if (!normalized || !EMAIL_REGEX.test(normalized)) throw new ApiError("VALIDATION_ERROR", "Invalid email address", { field: "email" });
		return normalized;
	}
	function validatePassword(raw, field = "password") {
		if (typeof raw !== "string" || raw.length < 8) throw new ApiError("VALIDATION_ERROR", `Password must be at least 8 characters`, {
			field,
			minLength: 8
		});
		if (raw.length > 128) throw new ApiError("VALIDATION_ERROR", `Password must not exceed 128 characters`, {
			field,
			maxLength: 128
		});
		return raw;
	}
	function validateDisplayName(raw) {
		if (typeof raw !== "string") throw new ApiError("VALIDATION_ERROR", "Display name is required", { field: "displayName" });
		const trimmed = raw.trim();
		if (trimmed.length === 0) throw new ApiError("VALIDATION_ERROR", "Display name cannot be empty", { field: "displayName" });
		if (trimmed.length > 100) throw new ApiError("VALIDATION_ERROR", `Display name must not exceed 100 characters`, { field: "displayName" });
		return trimmed;
	}
	var AuthService = class {
		constructor(deps) {
			_defineProperty(this, "store", void 0);
			_defineProperty(this, "lock", void 0);
			_defineProperty(this, "cache", void 0);
			_defineProperty(this, "crypto", void 0);
			_defineProperty(this, "config", void 0);
			_defineProperty(this, "now", void 0);
			_defineProperty(this, "pbkdf2Iterations", void 0);
			_defineProperty(this, "verifyResetCode", void 0);
			this.store = deps.store;
			this.lock = deps.lock;
			this.cache = deps.cache;
			this.crypto = deps.crypto;
			this.config = deps.config;
			this.now = deps.now ?? (() => Date.now());
			this.pbkdf2Iterations = deps.pbkdf2Iterations ?? 1e4;
			this.verifyResetCode = deps.verifyResetCode;
		}
		cacheKey(tokenHash) {
			return `${SESSION_CACHE_PREFIX}${tokenHash}`;
		}
		getPasswordResetMode() {
			return (this.config.getProperty("PASSWORD_RESET_MODE") ?? "DIRECT").trim().toUpperCase() === "EMAIL_OTP" ? "EMAIL_OTP" : "DIRECT";
		}
		readUsers() {
			return this.store.readAllRows(SHEET_NAMES.USERS).map((row) => deserializeUserRow(row));
		}
		readSessions() {
			return this.store.readAllRows(SHEET_NAMES.SESSIONS).map((row) => deserializeSessionRow(row));
		}
		createSessionForUser(user) {
			const nowMs = this.now();
			const createdAt = new Date(nowMs).toISOString();
			const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();
			const token = generateSessionToken(this.crypto);
			const tokenHash = hashToken(this.crypto, token);
			const sessionRecord = {
				tokenHash,
				userId: user.userId,
				expiresAt,
				revoked: false,
				createdAt
			};
			this.store.appendRows(SHEET_NAMES.SESSIONS, [serializeSessionRow(sessionRecord)]);
			const cached = {
				user,
				expiresAt
			};
			this.cache.put(this.cacheKey(tokenHash), JSON.stringify(cached), SESSION_CACHE_TTL_SECONDS);
			return {
				token,
				expiresAt,
				user
			};
		}
		revokeUserSessions(userId, keepTokenHash) {
			const sessions = this.readSessions();
			const keysToEvict = [];
			let modified = false;
			const updatedRows = sessions.map((session) => {
				if (session.userId === userId && !session.revoked && session.tokenHash !== keepTokenHash) {
					modified = true;
					keysToEvict.push(this.cacheKey(session.tokenHash));
					return serializeSessionRow({
						...session,
						revoked: true
					});
				}
				return serializeSessionRow(session);
			});
			if (modified) {
				this.store.replaceAllRows(SHEET_NAMES.SESSIONS, updatedRows);
				this.cache.removeAll(keysToEvict);
			}
		}
		/**
		* Resolve an opaque session token into a server-verified AuthContext.
		* Checks CacheService first, then falls back to the `sessions` and `users` tabs.
		*/
		resolveSession(token) {
			if (typeof token !== "string" || !token.trim()) throw new ApiError("UNAUTHORIZED", "Authentication token is required");
			const tokenHash = hashToken(this.crypto, token.trim());
			const key = this.cacheKey(tokenHash);
			const nowMs = this.now();
			const cachedRaw = this.cache.get(key);
			if (cachedRaw) {
				try {
					const cached = JSON.parse(cachedRaw);
					const expiresAtMs = Date.parse(cached.expiresAt);
					if (Number.isFinite(expiresAtMs) && expiresAtMs > nowMs && cached.user?.userId) return {
						userId: cached.user.userId,
						user: cached.user,
						tokenHash
					};
				} catch {}
				this.cache.remove(key);
			}
			const session = this.readSessions().find((s) => s.tokenHash === tokenHash);
			if (!session || session.revoked) throw new ApiError("UNAUTHORIZED", "Invalid or revoked session");
			const expiresAtMs = Date.parse(session.expiresAt);
			if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) throw new ApiError("UNAUTHORIZED", "Session has expired");
			const userRecord = this.readUsers().find((u) => u.userId === session.userId);
			if (!userRecord || userRecord.status !== "ACTIVE") throw new ApiError("UNAUTHORIZED", "Account is inactive or unavailable");
			const user = toAuthUser(userRecord);
			const remainingSec = Math.max(1, Math.floor((expiresAtMs - nowMs) / 1e3));
			const ttl = Math.min(SESSION_CACHE_TTL_SECONDS, remainingSec);
			this.cache.put(key, JSON.stringify({
				user,
				expiresAt: session.expiresAt
			}), ttl);
			return {
				userId: user.userId,
				user,
				tokenHash
			};
		}
		/**
		* Public: auth.signup
		* Creates an ACTIVE user with role USER, salted PBKDF2 hash, and immediate session.
		*/
		signup(payload) {
			const body = asRecord(payload);
			const email = normalizeAndValidateEmail(body.email);
			const password = validatePassword(body.password, "password");
			const displayName = validateDisplayName(body.displayName);
			return this.lock.withLock(() => {
				if (this.readUsers().some((u) => u.email === email)) throw new ApiError("CONFLICT", "An account with this email already exists", { field: "email" });
				const nowIso = new Date(this.now()).toISOString();
				const { hash, salt } = hashPassword(this.crypto, password, void 0, this.pbkdf2Iterations);
				const record = {
					userId: this.crypto.randomUuid(),
					email,
					displayName,
					passwordHash: hash,
					passwordSalt: salt,
					role: "USER",
					status: "ACTIVE",
					createdAt: nowIso,
					updatedAt: nowIso
				};
				this.store.appendRows(SHEET_NAMES.USERS, [serializeUserRow(record)]);
				return this.createSessionForUser(toAuthUser(record));
			});
		}
		/**
		* Public: auth.login
		* Verifies password using constant-time equality and checks ACTIVE status.
		*/
		login(payload) {
			const body = asRecord(payload);
			if (typeof body.email !== "string" || !body.email.trim()) throw new ApiError("VALIDATION_ERROR", "Email is required", { field: "email" });
			if (typeof body.password !== "string" || body.password.length === 0) throw new ApiError("VALIDATION_ERROR", "Password is required", { field: "password" });
			const email = body.email.trim().toLowerCase();
			const password = body.password;
			return this.lock.withLock(() => {
				const user = this.readUsers().find((u) => u.email === email);
				if (!user || user.status !== "ACTIVE") throw new ApiError("UNAUTHORIZED", "Invalid email or password");
				if (!verifyPassword(this.crypto, password, user.passwordSalt, user.passwordHash, this.pbkdf2Iterations)) throw new ApiError("UNAUTHORIZED", "Invalid email or password");
				return this.createSessionForUser(toAuthUser(user));
			});
		}
		/**
		* Protected: auth.me
		*/
		me(ctx) {
			return { user: ctx.user };
		}
		/**
		* Protected: auth.logout
		* Revokes the current session in the `sessions` tab and evicts it from CacheService.
		*/
		logout(ctx) {
			this.lock.withLock(() => {
				const sessions = this.readSessions();
				const idx = sessions.findIndex((s) => s.tokenHash === ctx.tokenHash && s.userId === ctx.userId);
				if (idx !== -1 && !sessions[idx].revoked) {
					const updated = {
						...sessions[idx],
						revoked: true
					};
					this.store.updateRowAt(SHEET_NAMES.SESSIONS, idx, serializeSessionRow(updated));
				}
				this.cache.remove(this.cacheKey(ctx.tokenHash));
			});
			return { loggedOut: true };
		}
		/**
		* Protected: auth.changePassword
		* Verifies current password, generates new salt + hash, and revokes all other sessions.
		*/
		changePassword(ctx, payload) {
			const body = asRecord(payload);
			if (typeof body.currentPassword !== "string" || body.currentPassword.length === 0) throw new ApiError("VALIDATION_ERROR", "Current password is required", { field: "currentPassword" });
			const newPassword = validatePassword(body.newPassword, "newPassword");
			const currentPassword = body.currentPassword;
			this.lock.withLock(() => {
				const users = this.readUsers();
				const idx = users.findIndex((u) => u.userId === ctx.userId);
				if (idx === -1 || users[idx].status !== "ACTIVE") throw new ApiError("UNAUTHORIZED", "Account is inactive or unavailable");
				const user = users[idx];
				if (!verifyPassword(this.crypto, currentPassword, user.passwordSalt, user.passwordHash, this.pbkdf2Iterations)) throw new ApiError("UNAUTHORIZED", "Current password is incorrect");
				const { hash, salt } = hashPassword(this.crypto, newPassword, void 0, this.pbkdf2Iterations);
				const updatedUser = {
					...user,
					passwordHash: hash,
					passwordSalt: salt,
					updatedAt: new Date(this.now()).toISOString()
				};
				this.store.updateRowAt(SHEET_NAMES.USERS, idx, serializeUserRow(updatedUser));
				this.revokeUserSessions(ctx.userId, ctx.tokenHash);
			});
			return { changed: true };
		}
		/**
		* Public: auth.resetPassword
		* Dev-phase DIRECT mode resets by email + newPassword and revokes all active sessions.
		* Accepts optional verificationCode so upgrading to EMAIL_OTP preserves the contract.
		*/
		resetPassword(payload) {
			const body = asRecord(payload);
			const email = normalizeAndValidateEmail(body.email);
			const newPassword = validatePassword(body.newPassword, "newPassword");
			const verificationCode = body.verificationCode === void 0 ? void 0 : String(body.verificationCode);
			if (this.getPasswordResetMode() === "EMAIL_OTP") {
				if (!verificationCode || !verificationCode.trim()) throw new ApiError("VALIDATION_ERROR", "Verification code is required", { field: "verificationCode" });
				if (!this.verifyResetCode || !this.verifyResetCode(email, verificationCode.trim())) throw new ApiError("UNAUTHORIZED", "Invalid or expired verification code");
			}
			this.lock.withLock(() => {
				const users = this.readUsers();
				const idx = users.findIndex((u) => u.email === email);
				if (idx === -1) throw new ApiError("NOT_FOUND", "No account found for this email");
				const user = users[idx];
				const { hash, salt } = hashPassword(this.crypto, newPassword, void 0, this.pbkdf2Iterations);
				const updatedUser = {
					...user,
					passwordHash: hash,
					passwordSalt: salt,
					updatedAt: new Date(this.now()).toISOString()
				};
				this.store.updateRowAt(SHEET_NAMES.USERS, idx, serializeUserRow(updatedUser));
				this.revokeUserSessions(user.userId);
			});
			return { reset: true };
		}
	};
	//#endregion
	//#region src/constants.ts
	var PROVIDER_OPTIONS = [
		"Dime",
		"Liberator",
		"FinansiaSyrus"
	];
	var VALIDATION = {
		SYMBOL_MAX_LENGTH: 10,
		QUANTITY_MAX: 1e6,
		PRICE_MIN: 1e-4,
		PRICE_MAX: 1e6,
		FX_RATE_MIN: 20,
		FX_RATE_MAX: 50,
		EARLIEST_YEAR: 2e3
	};
	var COUNTRY_WHT_INFO = {
		US: {
			code: "US",
			nameTH: "สหรัฐอเมริกา",
			nameEN: "United States",
			defaultWhtRate: 15,
			hasDTATreaty: true,
			noteTH: "US-Thai Tax Treaty Art.10: 15% สำหรับบุคคลธรรมดาที่มี W-8BEN (ไม่มี W-8BEN = 30%)",
			noteEN: "US-Thai Tax Treaty Art.10: 15% for individuals with W-8BEN (30% without)"
		},
		UK: {
			code: "UK",
			nameTH: "สหราชอาณาจักร",
			nameEN: "United Kingdom",
			defaultWhtRate: 0,
			hasDTATreaty: true,
			noteTH: "UK ไม่หัก WHT เงินปันผล — เสียภาษีตาม Thai PIT เท่านั้น",
			noteEN: "UK does not withhold tax on dividends — taxed under Thai PIT only"
		},
		SG: {
			code: "SG",
			nameTH: "สิงคโปร์",
			nameEN: "Singapore",
			defaultWhtRate: 0,
			hasDTATreaty: true,
			noteTH: "สิงคโปร์ไม่มี WHT เงินปันผล — เสียภาษีตาม Thai PIT เท่านั้น",
			noteEN: "Singapore has no dividend WHT — taxed under Thai PIT only"
		},
		OTHER: {
			code: "OTHER",
			nameTH: "อื่น ๆ",
			nameEN: "Other",
			defaultWhtRate: 0,
			hasDTATreaty: false,
			noteTH: "กรุณาตรวจสอบอัตรา WHT กับประเทศต้นทาง — อาจไม่มี DTA กับไทย",
			noteEN: "Please verify WHT rate — may not have DTA with Thailand"
		}
	};
	//#endregion
	//#region gas-backend/src/authzGuard.ts
	function requireAuth(authService, token) {
		return authService.resolveSession(token);
	}
	function assertOwnership(ownerUserId, ctx, resourceLabel = "record") {
		if (!ownerUserId || ownerUserId !== ctx.userId) throw new ApiError("FORBIDDEN", `You do not have permission to access this ${resourceLabel}`);
	}
	//#endregion
	//#region gas-backend/src/ledgerService.ts
	var DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
	var HTTP_URL_REGEX = /^https?:\/\/[^\s/$.?#].\S*$/i;
	var VALID_PROVIDERS = new Set(PROVIDER_OPTIONS);
	var VALID_COUNTRIES = new Set(Object.keys(COUNTRY_WHT_INFO));
	function asObject(value, label = "payload") {
		if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError("VALIDATION_ERROR", `${label} must be an object`);
		return value;
	}
	function requireNonEmptyString(value, field) {
		if (typeof value !== "string" || value.trim().length === 0) throw new ApiError("VALIDATION_ERROR", `${field} is required`, { field });
		return value.trim();
	}
	function optionalString(value, field) {
		if (value === void 0 || value === null || value === "") return void 0;
		if (typeof value !== "string") throw new ApiError("VALIDATION_ERROR", `${field} must be a string`, { field });
		return value;
	}
	function requireDateString(value, field) {
		const s = requireNonEmptyString(value, field);
		if (!DATE_REGEX.test(s)) throw new ApiError("VALIDATION_ERROR", `${field} must be in YYYY-MM-DD format`, { field });
		const [yStr, mStr, dStr] = s.split("-");
		const year = Number(yStr);
		const month = Number(mStr);
		const day = Number(dStr);
		const dt = new Date(Date.UTC(year, month - 1, day));
		if (year < VALIDATION.EARLIEST_YEAR || dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) throw new ApiError("VALIDATION_ERROR", `${field} is not a valid calendar date`, { field });
		return s;
	}
	function requireFiniteNumber(value, field) {
		if (typeof value !== "number" || !Number.isFinite(value)) throw new ApiError("VALIDATION_ERROR", `${field} must be a finite number`, { field });
		return value;
	}
	function optionalNonNegativeNumber(value, field) {
		if (value === void 0 || value === null || value === "") return void 0;
		const n = requireFiniteNumber(value, field);
		if (n < 0) throw new ApiError("VALIDATION_ERROR", `${field} must be >= 0`, { field });
		return n;
	}
	function validateDocRef(value, field = "docRef") {
		if (value === void 0 || value === null) return void 0;
		if (typeof value !== "string") throw new ApiError("VALIDATION_ERROR", `${field} must be a string`, { field });
		const trimmed = value.trim();
		if (trimmed.length === 0) return void 0;
		if (!HTTP_URL_REGEX.test(trimmed)) throw new ApiError("VALIDATION_ERROR", `${field} must be a valid http:// or https:// URL`, { field });
		return trimmed;
	}
	function validateFxRate(value, field) {
		const fx = requireFiniteNumber(value, field);
		if (fx < VALIDATION.FX_RATE_MIN || fx > VALIDATION.FX_RATE_MAX) throw new ApiError("VALIDATION_ERROR", `${field} must be between ${VALIDATION.FX_RATE_MIN} and ${VALIDATION.FX_RATE_MAX}`, {
			field,
			min: VALIDATION.FX_RATE_MIN,
			max: VALIDATION.FX_RATE_MAX
		});
		return fx;
	}
	function validateTradePayload(raw) {
		const body = asObject(raw, "trade");
		const id = requireNonEmptyString(body.id, "id");
		const date = requireDateString(body.date, "date");
		const symbol = requireNonEmptyString(body.symbol, "symbol");
		if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) throw new ApiError("VALIDATION_ERROR", `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`, { field: "symbol" });
		const type = requireNonEmptyString(body.type, "type");
		if (type !== "BUY" && type !== "SELL") throw new ApiError("VALIDATION_ERROR", "type must be BUY or SELL", { field: "type" });
		const provider = requireNonEmptyString(body.provider, "provider");
		if (!VALID_PROVIDERS.has(provider)) throw new ApiError("VALIDATION_ERROR", `Unsupported provider: ${provider}`, { field: "provider" });
		const quantity = requireFiniteNumber(body.quantity, "quantity");
		if (quantity <= 0 || quantity > VALIDATION.QUANTITY_MAX) throw new ApiError("VALIDATION_ERROR", `quantity must be > 0 and <= ${VALIDATION.QUANTITY_MAX}`, { field: "quantity" });
		const priceUSD = requireFiniteNumber(body.priceUSD, "priceUSD");
		if (priceUSD < VALIDATION.PRICE_MIN || priceUSD > VALIDATION.PRICE_MAX) throw new ApiError("VALIDATION_ERROR", `priceUSD must be between ${VALIDATION.PRICE_MIN} and ${VALIDATION.PRICE_MAX}`, { field: "priceUSD" });
		const grossAmountUSD = optionalNonNegativeNumber(body.grossAmountUSD, "grossAmountUSD");
		const commissionUSD = requireFiniteNumber(body.commissionUSD, "commissionUSD");
		if (commissionUSD < 0) throw new ApiError("VALIDATION_ERROR", "commissionUSD must be >= 0", { field: "commissionUSD" });
		const exchangeFeeUSD = optionalNonNegativeNumber(body.exchangeFeeUSD, "exchangeFeeUSD") ?? 0;
		const tafFeeUSD = optionalNonNegativeNumber(body.tafFeeUSD, "tafFeeUSD") ?? 0;
		const commissionRebateUSD = optionalNonNegativeNumber(body.commissionRebateUSD, "commissionRebateUSD") ?? 0;
		const vatUSD = optionalNonNegativeNumber(body.vatUSD, "vatUSD") ?? 0;
		const notes = optionalString(body.notes, "notes");
		const trade = {
			id,
			date,
			symbol,
			type,
			provider,
			quantity,
			priceUSD,
			commissionUSD,
			exchangeFeeUSD,
			tafFeeUSD,
			commissionRebateUSD,
			vatUSD
		};
		if (grossAmountUSD !== void 0) trade.grossAmountUSD = grossAmountUSD;
		if (notes !== void 0) trade.notes = notes;
		return trade;
	}
	function validateRemittancePayload(raw) {
		const body = asObject(raw, "remittance");
		const id = requireNonEmptyString(body.id, "id");
		const sellTradeId = requireNonEmptyString(body.sellTradeId, "sellTradeId");
		const amountUSD = requireFiniteNumber(body.amountUSD, "amountUSD");
		if (amountUSD <= 0) throw new ApiError("VALIDATION_ERROR", "amountUSD must be > 0", { field: "amountUSD" });
		const remitDate = requireDateString(body.remitDate, "remitDate");
		const fxRateTHB = validateFxRate(body.fxRateTHB, "fxRateTHB");
		const notes = optionalString(body.notes, "notes");
		const docRef = validateDocRef(body.docRef, "docRef");
		const remittance = {
			id,
			sellTradeId,
			amountUSD,
			remitDate,
			fxRateTHB
		};
		if (notes !== void 0) remittance.notes = notes;
		if (docRef !== void 0) remittance.docRef = docRef;
		return remittance;
	}
	function validateDividendSourcePayload(raw) {
		const body = asObject(raw, "dividend");
		const id = requireNonEmptyString(body.id, "id");
		const date = requireDateString(body.date, "date");
		const symbol = requireNonEmptyString(body.symbol, "symbol");
		if (symbol.length > VALIDATION.SYMBOL_MAX_LENGTH) throw new ApiError("VALIDATION_ERROR", `symbol must be at most ${VALIDATION.SYMBOL_MAX_LENGTH} characters`, { field: "symbol" });
		const country = requireNonEmptyString(body.country, "country");
		if (!VALID_COUNTRIES.has(country)) throw new ApiError("VALIDATION_ERROR", `Unsupported country: ${country}`, { field: "country" });
		const grossAmountUSD = requireFiniteNumber(body.grossAmountUSD, "grossAmountUSD");
		if (grossAmountUSD <= 0) throw new ApiError("VALIDATION_ERROR", "grossAmountUSD must be > 0", { field: "grossAmountUSD" });
		const whtRate = requireFiniteNumber(body.whtRate, "whtRate");
		if (whtRate < 0 || whtRate > 100) throw new ApiError("VALIDATION_ERROR", "whtRate must be between 0 and 100", { field: "whtRate" });
		const whtAmountUSD = body.whtAmountUSD === void 0 ? grossAmountUSD * (whtRate / 100) : requireFiniteNumber(body.whtAmountUSD, "whtAmountUSD");
		if (whtAmountUSD < 0) throw new ApiError("VALIDATION_ERROR", "whtAmountUSD must be >= 0", { field: "whtAmountUSD" });
		const netAmountUSD = body.netAmountUSD === void 0 ? grossAmountUSD - whtAmountUSD : requireFiniteNumber(body.netAmountUSD, "netAmountUSD");
		if (netAmountUSD <= 0) throw new ApiError("VALIDATION_ERROR", "netAmountUSD must be > 0", { field: "netAmountUSD" });
		const dividendFxRate = validateFxRate(body.dividendFxRate, "dividendFxRate");
		const notes = optionalString(body.notes, "notes");
		const dividend = {
			id,
			date,
			symbol,
			country,
			grossAmountUSD,
			whtRate,
			whtAmountUSD,
			netAmountUSD,
			dividendFxRate
		};
		if (notes !== void 0) dividend.notes = notes;
		const remittances = [];
		if (body.remittances !== void 0) {
			if (!Array.isArray(body.remittances)) throw new ApiError("VALIDATION_ERROR", "remittances must be an array", { field: "remittances" });
			for (const item of body.remittances) {
				const remit = validateDividendRemitPayload(item);
				remittances.push({
					...remit,
					dividendId: id
				});
			}
		}
		return {
			dividend,
			remittances
		};
	}
	function validateDividendRemitPayload(raw) {
		const body = asObject(raw, "dividendRemit");
		const id = requireNonEmptyString(body.id, "id");
		const dividendId = requireNonEmptyString(body.dividendId, "dividendId");
		const amountUSD = requireFiniteNumber(body.amountUSD, "amountUSD");
		if (amountUSD <= 0) throw new ApiError("VALIDATION_ERROR", "amountUSD must be > 0", { field: "amountUSD" });
		const remitDate = requireDateString(body.remitDate, "remitDate");
		const remitFxRate = validateFxRate(body.remitFxRate, "remitFxRate");
		const notes = optionalString(body.notes, "notes");
		const docRef = validateDocRef(body.docRef, "docRef");
		const remit = {
			id,
			dividendId,
			amountUSD,
			remitDate,
			remitFxRate
		};
		if (notes !== void 0) remit.notes = notes;
		if (docRef !== void 0) remit.docRef = docRef;
		return remit;
	}
	function validateFilingFigures(raw, expectedYear) {
		const body = asObject(raw, "figures");
		return {
			year: body.year === void 0 ? expectedYear : requireFiniteNumber(body.year, "figures.year"),
			dividendGrossTHB: requireFiniteNumber(body.dividendGrossTHB, "figures.dividendGrossTHB"),
			dividendCreditTHB: requireFiniteNumber(body.dividendCreditTHB, "figures.dividendCreditTHB"),
			capitalGainTHB: requireFiniteNumber(body.capitalGainTHB, "figures.capitalGainTHB"),
			totalAssessableTHB: requireFiniteNumber(body.totalAssessableTHB, "figures.totalAssessableTHB"),
			remittedUSD: requireFiniteNumber(body.remittedUSD, "figures.remittedUSD")
		};
	}
	function validateTaxYear(raw) {
		const year = requireFiniteNumber(raw, "year");
		if (!Number.isInteger(year) || year < VALIDATION.EARLIEST_YEAR || year > 2100) throw new ApiError("VALIDATION_ERROR", `year must be an integer between ${VALIDATION.EARLIEST_YEAR} and 2100`, { field: "year" });
		return year;
	}
	var LedgerService = class {
		constructor(deps) {
			_defineProperty(this, "store", void 0);
			_defineProperty(this, "lock", void 0);
			_defineProperty(this, "now", void 0);
			this.store = deps.store;
			this.lock = deps.lock;
			this.now = deps.now ?? (() => Date.now());
		}
		nowIso() {
			return new Date(this.now()).toISOString();
		}
		tz() {
			return this.store.getTimeZone();
		}
		readAllTrades() {
			const tz = this.tz();
			return this.store.readAllRows(SHEET_NAMES.TRADES).map((row) => deserializeTradeRow(row, tz));
		}
		readAllRemittances() {
			const tz = this.tz();
			return this.store.readAllRows(SHEET_NAMES.REMITTANCES).map((row) => deserializeRemittanceRow(row, tz));
		}
		readAllSaleMetadata() {
			return this.store.readAllRows(SHEET_NAMES.SALE_METADATA).map((row) => deserializeSaleMetadataRow(row));
		}
		readAllDividends() {
			const tz = this.tz();
			return this.store.readAllRows(SHEET_NAMES.DIVIDENDS).map((row) => deserializeDividendRow(row, tz));
		}
		readAllDividendRemits() {
			const tz = this.tz();
			return this.store.readAllRows(SHEET_NAMES.DIVIDEND_REMITS).map((row) => deserializeDividendRemitRow(row, tz));
		}
		readAllYearLocks() {
			return this.store.readAllRows(SHEET_NAMES.YEAR_LOCKS).map((row) => deserializeYearLockRow(row));
		}
		/**
		* Look up a row by ID, preferring the caller's own row if duplicate IDs exist
		* across users, and enforcing ownership via assertOwnership if only another
		* user's row matches.
		*/
		findOwnedRowIndex(rows, matchesId, ctx, resourceLabel) {
			const ownedIndex = rows.findIndex((r) => matchesId(r) && r.userId === ctx.userId);
			if (ownedIndex !== -1) return {
				index: ownedIndex,
				row: rows[ownedIndex]
			};
			const foreignRow = rows.find((r) => matchesId(r));
			if (foreignRow) assertOwnership(foreignRow.userId, ctx, resourceLabel);
			throw new ApiError("NOT_FOUND", `${resourceLabel} not found`);
		}
		bootstrapLoadAll(ctx) {
			const trades = this.readAllTrades().filter((r) => r.userId === ctx.userId).map((r) => r.trade);
			const remittances = this.readAllRemittances().filter((r) => r.userId === ctx.userId).map((r) => r.remittance);
			const saleMetadata = this.readAllSaleMetadata().filter((r) => r.userId === ctx.userId).map((r) => r.metadata);
			const userDividendRows = this.readAllDividends().filter((r) => r.userId === ctx.userId);
			const userDivRemitRows = this.readAllDividendRemits().filter((r) => r.userId === ctx.userId);
			const divById = /* @__PURE__ */ new Map();
			const remitsByDivId = /* @__PURE__ */ new Map();
			for (const d of userDividendRows) {
				divById.set(d.dividend.id, d.dividend);
				remitsByDivId.set(d.dividend.id, []);
			}
			for (const r of userDivRemitRows) {
				const list = remitsByDivId.get(r.remit.dividendId);
				if (list) list.push(r.remit);
			}
			const dividends = userDividendRows.map((d) => hydrateDividendRecord(d.dividend, remitsByDivId.get(d.dividend.id) ?? []));
			const dividendRemits = [];
			for (const r of userDivRemitRows) {
				const parent = divById.get(r.remit.dividendId);
				if (parent) dividendRemits.push(hydrateDividendRemittance(r.remit, parent));
			}
			const yearLocks = {};
			for (const row of this.readAllYearLocks()) if (row.userId === ctx.userId) yearLocks[row.taxYear] = row.lock;
			return {
				trades,
				remittances,
				saleMetadata,
				dividends,
				dividendRemits,
				yearLocks
			};
		}
		createTrade(ctx, payload) {
			const trade = validateTradePayload(payload);
			return this.lock.withLock(() => {
				if (this.readAllTrades().some((r) => r.userId === ctx.userId && r.trade.id === trade.id)) throw new ApiError("CONFLICT", `Trade "${trade.id}" already exists`);
				this.store.appendRows(SHEET_NAMES.TRADES, [serializeTradeRow(ctx.userId, trade, this.nowIso())]);
				return trade;
			});
		}
		updateTrade(ctx, payload) {
			const trade = validateTradePayload(payload);
			return this.lock.withLock(() => {
				const rows = this.readAllTrades();
				const { index } = this.findOwnedRowIndex(rows, (r) => r.trade.id === trade.id, ctx, "trade");
				this.store.updateRowAt(SHEET_NAMES.TRADES, index, serializeTradeRow(ctx.userId, trade, this.nowIso()));
				return trade;
			});
		}
		deleteTrade(ctx, payload) {
			const id = requireNonEmptyString(asObject(payload).id, "id");
			return this.lock.withLock(() => {
				const tradeRows = this.readAllTrades();
				const { index } = this.findOwnedRowIndex(tradeRows, (r) => r.trade.id === id, ctx, "trade");
				this.store.deleteRowIndices(SHEET_NAMES.TRADES, [index]);
				const remitRows = this.readAllRemittances();
				const remitIndicesToDelete = [];
				remitRows.forEach((r, idx) => {
					if (r.userId === ctx.userId && r.remittance.sellTradeId === id) remitIndicesToDelete.push(idx);
				});
				if (remitIndicesToDelete.length > 0) this.store.deleteRowIndices(SHEET_NAMES.REMITTANCES, remitIndicesToDelete);
				const metaRows = this.readAllSaleMetadata();
				const metaIndicesToDelete = [];
				metaRows.forEach((m, idx) => {
					if (m.userId === ctx.userId && m.metadata.sellTradeId === id) metaIndicesToDelete.push(idx);
				});
				if (metaIndicesToDelete.length > 0) this.store.deleteRowIndices(SHEET_NAMES.SALE_METADATA, metaIndicesToDelete);
				return {
					id,
					deleted: true
				};
			});
		}
		importBulkTrades(ctx, payload) {
			const body = asObject(payload);
			if (!Array.isArray(body.trades)) throw new ApiError("VALIDATION_ERROR", "trades must be an array", { field: "trades" });
			const incomingTrades = [];
			const seenIds = /* @__PURE__ */ new Set();
			for (const item of body.trades) {
				const trade = validateTradePayload(item);
				if (seenIds.has(trade.id)) throw new ApiError("VALIDATION_ERROR", `Duplicate trade id "${trade.id}" in import payload`, { field: "trades" });
				seenIds.add(trade.id);
				incomingTrades.push(trade);
			}
			const survivingSellIds = new Set(incomingTrades.filter((t) => t.type === "SELL").map((t) => t.id));
			return this.lock.withLock(() => {
				const updatedAt = this.nowIso();
				const otherUsersTradeRows = this.readAllTrades().filter((r) => r.userId !== ctx.userId).map((r) => serializeTradeRow(r.userId, r.trade, r.updatedAt));
				const callerTradeRows = incomingTrades.map((t) => serializeTradeRow(ctx.userId, t, updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.TRADES, [...otherUsersTradeRows, ...callerTradeRows]);
				const allRemits = this.readAllRemittances();
				let preservedRemittances = 0;
				let removedRemittances = 0;
				const nextRemitRows = [];
				for (const r of allRemits) if (r.userId !== ctx.userId) nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
				else if (survivingSellIds.has(r.remittance.sellTradeId)) {
					preservedRemittances += 1;
					nextRemitRows.push(serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
				} else removedRemittances += 1;
				this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, nextRemitRows);
				const allMeta = this.readAllSaleMetadata();
				const nextMetaRows = [];
				for (const m of allMeta) if (m.userId !== ctx.userId || survivingSellIds.has(m.metadata.sellTradeId)) nextMetaRows.push(serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, nextMetaRows);
				return {
					count: incomingTrades.length,
					trades: incomingTrades,
					preservedRemittances,
					removedRemittances
				};
			});
		}
		clearAllTrades(ctx) {
			return this.lock.withLock(() => {
				const keptTrades = this.readAllTrades().filter((r) => r.userId !== ctx.userId).map((r) => serializeTradeRow(r.userId, r.trade, r.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.TRADES, keptTrades);
				const keptRemits = this.readAllRemittances().filter((r) => r.userId !== ctx.userId).map((r) => serializeRemittanceRow(r.userId, r.remittance, r.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.REMITTANCES, keptRemits);
				const keptMeta = this.readAllSaleMetadata().filter((r) => r.userId !== ctx.userId).map((m) => serializeSaleMetadataRow(m.userId, m.metadata, m.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.SALE_METADATA, keptMeta);
				return { cleared: true };
			});
		}
		createRemittance(ctx, payload) {
			const remittance = validateRemittancePayload(payload);
			return this.lock.withLock(() => {
				const trades = this.readAllTrades();
				const { row: parentTrade } = this.findOwnedRowIndex(trades, (r) => r.trade.id === remittance.sellTradeId, ctx, "sell trade");
				if (parentTrade.trade.type !== "SELL") throw new ApiError("VALIDATION_ERROR", "Remittances can only be attached to SELL trades", { field: "sellTradeId" });
				if (this.readAllRemittances().some((r) => r.userId === ctx.userId && r.remittance.id === remittance.id)) throw new ApiError("CONFLICT", `Remittance "${remittance.id}" already exists`);
				this.store.appendRows(SHEET_NAMES.REMITTANCES, [serializeRemittanceRow(ctx.userId, remittance, this.nowIso())]);
				return remittance;
			});
		}
		updateRemittance(ctx, payload) {
			const remittance = validateRemittancePayload(payload);
			return this.lock.withLock(() => {
				const remits = this.readAllRemittances();
				const { index } = this.findOwnedRowIndex(remits, (r) => r.remittance.id === remittance.id, ctx, "remittance");
				const trades = this.readAllTrades();
				const { row: parentTrade } = this.findOwnedRowIndex(trades, (r) => r.trade.id === remittance.sellTradeId, ctx, "sell trade");
				if (parentTrade.trade.type !== "SELL") throw new ApiError("VALIDATION_ERROR", "Remittances can only be attached to SELL trades", { field: "sellTradeId" });
				this.store.updateRowAt(SHEET_NAMES.REMITTANCES, index, serializeRemittanceRow(ctx.userId, remittance, this.nowIso()));
				return remittance;
			});
		}
		deleteRemittance(ctx, payload) {
			const body = asObject(payload);
			const id = requireNonEmptyString(body.id, "id");
			const sellTradeId = requireNonEmptyString(body.sellTradeId, "sellTradeId");
			return this.lock.withLock(() => {
				const remits = this.readAllRemittances();
				const { index, row } = this.findOwnedRowIndex(remits, (r) => r.remittance.id === id, ctx, "remittance");
				if (row.remittance.sellTradeId !== sellTradeId) throw new ApiError("NOT_FOUND", "Remittance not found for the specified sell trade");
				this.store.deleteRowIndices(SHEET_NAMES.REMITTANCES, [index]);
				return {
					id,
					sellTradeId,
					deleted: true
				};
			});
		}
		setRemittanceDocRef(ctx, payload) {
			const body = asObject(payload);
			const id = requireNonEmptyString(body.id, "id");
			const sellTradeId = requireNonEmptyString(body.sellTradeId, "sellTradeId");
			const docRef = validateDocRef(body.docRef, "docRef");
			return this.lock.withLock(() => {
				const remits = this.readAllRemittances();
				const { index, row } = this.findOwnedRowIndex(remits, (r) => r.remittance.id === id, ctx, "remittance");
				if (row.remittance.sellTradeId !== sellTradeId) throw new ApiError("NOT_FOUND", "Remittance not found for the specified sell trade");
				const updated = { ...row.remittance };
				if (docRef !== void 0) updated.docRef = docRef;
				else delete updated.docRef;
				this.store.updateRowAt(SHEET_NAMES.REMITTANCES, index, serializeRemittanceRow(ctx.userId, updated, this.nowIso()));
				return docRef !== void 0 ? {
					id,
					sellTradeId,
					docRef
				} : {
					id,
					sellTradeId
				};
			});
		}
		upsertSaleMeta(ctx, payload) {
			const body = asObject(payload);
			const sellTradeId = requireNonEmptyString(body.sellTradeId, "sellTradeId");
			const hasReinvested = "reinvestedUSD" in body;
			const hasNote = "note" in body;
			const reinvestedUSD = hasReinvested ? optionalNonNegativeNumber(body.reinvestedUSD, "reinvestedUSD") : void 0;
			const note = hasNote ? optionalString(body.note, "note") : void 0;
			return this.lock.withLock(() => {
				const trades = this.readAllTrades();
				const { row: parentTrade } = this.findOwnedRowIndex(trades, (r) => r.trade.id === sellTradeId, ctx, "sell trade");
				if (parentTrade.trade.type !== "SELL") throw new ApiError("VALIDATION_ERROR", "Sale metadata can only be attached to SELL trades", { field: "sellTradeId" });
				const rows = this.readAllSaleMetadata();
				const idx = rows.findIndex((r) => r.userId === ctx.userId && r.metadata.sellTradeId === sellTradeId);
				const existing = idx !== -1 ? rows[idx].metadata : void 0;
				const merged = { sellTradeId };
				const finalReinvested = hasReinvested ? reinvestedUSD : existing?.reinvestedUSD;
				const finalNote = hasNote ? note : existing?.note;
				if (finalReinvested !== void 0) merged.reinvestedUSD = finalReinvested;
				if (finalNote !== void 0) merged.note = finalNote;
				const serialized = serializeSaleMetadataRow(ctx.userId, merged, this.nowIso());
				if (idx !== -1) this.store.updateRowAt(SHEET_NAMES.SALE_METADATA, idx, serialized);
				else this.store.appendRows(SHEET_NAMES.SALE_METADATA, [serialized]);
				return merged;
			});
		}
		createDividend(ctx, payload) {
			const { dividend, remittances } = validateDividendSourcePayload(payload);
			return this.lock.withLock(() => {
				if (this.readAllDividends().some((r) => r.userId === ctx.userId && r.dividend.id === dividend.id)) throw new ApiError("CONFLICT", `Dividend "${dividend.id}" already exists`);
				const now = this.nowIso();
				this.store.appendRows(SHEET_NAMES.DIVIDENDS, [serializeDividendRow(ctx.userId, dividend, now)]);
				if (remittances.length > 0) this.store.appendRows(SHEET_NAMES.DIVIDEND_REMITS, remittances.map((r) => serializeDividendRemitRow(ctx.userId, r, now)));
				return hydrateDividendRecord(dividend, remittances);
			});
		}
		updateDividend(ctx, payload) {
			const { dividend } = validateDividendSourcePayload(payload);
			return this.lock.withLock(() => {
				const rows = this.readAllDividends();
				const { index } = this.findOwnedRowIndex(rows, (r) => r.dividend.id === dividend.id, ctx, "dividend");
				this.store.updateRowAt(SHEET_NAMES.DIVIDENDS, index, serializeDividendRow(ctx.userId, dividend, this.nowIso()));
				const remits = this.readAllDividendRemits().filter((r) => r.userId === ctx.userId && r.remit.dividendId === dividend.id).map((r) => r.remit);
				return hydrateDividendRecord(dividend, remits);
			});
		}
		deleteDividend(ctx, payload) {
			const id = requireNonEmptyString(asObject(payload).id, "id");
			return this.lock.withLock(() => {
				const divRows = this.readAllDividends();
				const { index } = this.findOwnedRowIndex(divRows, (r) => r.dividend.id === id, ctx, "dividend");
				this.store.deleteRowIndices(SHEET_NAMES.DIVIDENDS, [index]);
				const remitRows = this.readAllDividendRemits();
				const remitIndices = [];
				remitRows.forEach((r, idx) => {
					if (r.userId === ctx.userId && r.remit.dividendId === id) remitIndices.push(idx);
				});
				if (remitIndices.length > 0) this.store.deleteRowIndices(SHEET_NAMES.DIVIDEND_REMITS, remitIndices);
				return {
					id,
					deleted: true
				};
			});
		}
		importBulkDividends(ctx, payload) {
			const body = asObject(payload);
			if (!Array.isArray(body.dividends)) throw new ApiError("VALIDATION_ERROR", "dividends must be an array", { field: "dividends" });
			const parsedIncoming = [];
			const seenIds = /* @__PURE__ */ new Set();
			for (const item of body.dividends) {
				const parsed = validateDividendSourcePayload(item);
				if (seenIds.has(parsed.dividend.id)) throw new ApiError("VALIDATION_ERROR", `Duplicate dividend id "${parsed.dividend.id}" in import payload`, { field: "dividends" });
				seenIds.add(parsed.dividend.id);
				parsedIncoming.push(parsed);
			}
			return this.lock.withLock(() => {
				const now = this.nowIso();
				const otherUsersDivRows = this.readAllDividends().filter((r) => r.userId !== ctx.userId).map((r) => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
				const callerDivRows = parsedIncoming.map((item) => serializeDividendRow(ctx.userId, item.dividend, now));
				this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, [...otherUsersDivRows, ...callerDivRows]);
				const allRemits = this.readAllDividendRemits();
				const otherUsersRemitRows = allRemits.filter((r) => r.userId !== ctx.userId).map((r) => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));
				const existingCallerRemitsByDiv = /* @__PURE__ */ new Map();
				for (const r of allRemits) {
					if (r.userId !== ctx.userId) continue;
					const list = existingCallerRemitsByDiv.get(r.remit.dividendId) ?? [];
					list.push(r.remit);
					existingCallerRemitsByDiv.set(r.remit.dividendId, list);
				}
				const callerMergedRemitRows = [];
				const hydratedDividends = [];
				for (const item of parsedIncoming) {
					const byId = /* @__PURE__ */ new Map();
					for (const existing of existingCallerRemitsByDiv.get(item.dividend.id) ?? []) byId.set(existing.id, existing);
					for (const incoming of item.remittances) byId.set(incoming.id, incoming);
					const mergedRemits = Array.from(byId.values()).sort((a, b) => a.remitDate.localeCompare(b.remitDate));
					for (const r of mergedRemits) callerMergedRemitRows.push(serializeDividendRemitRow(ctx.userId, r, now));
					hydratedDividends.push(hydrateDividendRecord(item.dividend, mergedRemits));
				}
				this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, [...otherUsersRemitRows, ...callerMergedRemitRows]);
				return {
					count: hydratedDividends.length,
					dividends: hydratedDividends
				};
			});
		}
		clearAllDividends(ctx) {
			return this.lock.withLock(() => {
				const keptDivs = this.readAllDividends().filter((r) => r.userId !== ctx.userId).map((r) => serializeDividendRow(r.userId, r.dividend, r.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.DIVIDENDS, keptDivs);
				const keptRemits = this.readAllDividendRemits().filter((r) => r.userId !== ctx.userId).map((r) => serializeDividendRemitRow(r.userId, r.remit, r.updatedAt));
				this.store.replaceAllRows(SHEET_NAMES.DIVIDEND_REMITS, keptRemits);
				return { cleared: true };
			});
		}
		createDividendRemit(ctx, payload) {
			const remit = validateDividendRemitPayload(payload);
			return this.lock.withLock(() => {
				const divRows = this.readAllDividends();
				const { row: parentDiv } = this.findOwnedRowIndex(divRows, (r) => r.dividend.id === remit.dividendId, ctx, "dividend");
				if (this.readAllDividendRemits().some((r) => r.userId === ctx.userId && r.remit.id === remit.id)) throw new ApiError("CONFLICT", `Dividend remittance "${remit.id}" already exists`);
				this.store.appendRows(SHEET_NAMES.DIVIDEND_REMITS, [serializeDividendRemitRow(ctx.userId, remit, this.nowIso())]);
				return hydrateDividendRemittance(remit, parentDiv.dividend);
			});
		}
		deleteDividendRemit(ctx, payload) {
			const body = asObject(payload);
			const id = requireNonEmptyString(body.id, "id");
			const dividendId = requireNonEmptyString(body.dividendId, "dividendId");
			return this.lock.withLock(() => {
				const remits = this.readAllDividendRemits();
				const { index, row } = this.findOwnedRowIndex(remits, (r) => r.remit.id === id, ctx, "dividend remittance");
				if (row.remit.dividendId !== dividendId) throw new ApiError("NOT_FOUND", "Dividend remittance not found for the specified dividend");
				this.store.deleteRowIndices(SHEET_NAMES.DIVIDEND_REMITS, [index]);
				return {
					id,
					dividendId,
					deleted: true
				};
			});
		}
		setDividendRemitDocRef(ctx, payload) {
			const body = asObject(payload);
			const id = requireNonEmptyString(body.id, "id");
			const dividendId = requireNonEmptyString(body.dividendId, "dividendId");
			const docRef = validateDocRef(body.docRef, "docRef");
			return this.lock.withLock(() => {
				const remits = this.readAllDividendRemits();
				const { index, row } = this.findOwnedRowIndex(remits, (r) => r.remit.id === id, ctx, "dividend remittance");
				if (row.remit.dividendId !== dividendId) throw new ApiError("NOT_FOUND", "Dividend remittance not found for the specified dividend");
				const updated = { ...row.remit };
				if (docRef !== void 0) updated.docRef = docRef;
				else delete updated.docRef;
				this.store.updateRowAt(SHEET_NAMES.DIVIDEND_REMITS, index, serializeDividendRemitRow(ctx.userId, updated, this.nowIso()));
				return docRef !== void 0 ? {
					id,
					dividendId,
					docRef
				} : {
					id,
					dividendId
				};
			});
		}
		lockYear(ctx, payload) {
			const body = asObject(payload);
			const year = validateTaxYear(body.year);
			const lockedAt = typeof body.lockedAt === "string" && body.lockedAt.trim().length > 0 ? body.lockedAt.trim() : this.nowIso();
			const figures = validateFilingFigures(body.figures, year);
			return this.lock.withLock(() => {
				const idx = this.readAllYearLocks().findIndex((r) => r.userId === ctx.userId && r.taxYear === year);
				const lock = {
					lockedAt,
					figures
				};
				const serialized = serializeYearLockRow(ctx.userId, year, lock);
				if (idx !== -1) this.store.updateRowAt(SHEET_NAMES.YEAR_LOCKS, idx, serialized);
				else this.store.appendRows(SHEET_NAMES.YEAR_LOCKS, [serialized]);
				return {
					year,
					lockedAt,
					figures
				};
			});
		}
		unlockYear(ctx, payload) {
			const year = validateTaxYear(asObject(payload).year);
			return this.lock.withLock(() => {
				const rows = this.readAllYearLocks();
				const indices = [];
				rows.forEach((r, idx) => {
					if (r.userId === ctx.userId && r.taxYear === year) indices.push(idx);
				});
				if (indices.length > 0) this.store.deleteRowIndices(SHEET_NAMES.YEAR_LOCKS, indices);
				return {
					year,
					unlocked: true
				};
			});
		}
	};
	//#endregion
	//#region gas-backend/src/router.ts
	function parseRequest(raw) {
		let parsed = raw;
		if (typeof raw === "string") try {
			parsed = JSON.parse(raw);
		} catch {
			throw new ApiError("VALIDATION_ERROR", "Malformed JSON request");
		}
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ApiError("VALIDATION_ERROR", "Request must be an object or JSON string");
		const obj = parsed;
		if (typeof obj.action !== "string" || !obj.action.trim()) throw new ApiError("VALIDATION_ERROR", "Request action is required", { field: "action" });
		return {
			action: obj.action.trim(),
			token: obj.token === void 0 || obj.token === null ? null : typeof obj.token === "string" ? obj.token : null,
			payload: obj.payload
		};
	}
	function createApiRouter(deps) {
		const { auth, ledger } = deps;
		return function handleApiRequest(requestInput) {
			try {
				const req = parseRequest(requestInput);
				switch (req.action) {
					case "auth.signup": return {
						ok: true,
						data: auth.signup(req.payload)
					};
					case "auth.login": return {
						ok: true,
						data: auth.login(req.payload)
					};
					case "auth.resetPassword": return {
						ok: true,
						data: auth.resetPassword(req.payload)
					};
					default: break;
				}
				const dispatchProtected = () => {
					switch (req.action) {
						case "auth.me": {
							const ctx = requireAuth(auth, req.token);
							return auth.me(ctx);
						}
						case "auth.logout": {
							const ctx = requireAuth(auth, req.token);
							return auth.logout(ctx);
						}
						case "auth.changePassword": {
							const ctx = requireAuth(auth, req.token);
							return auth.changePassword(ctx, req.payload);
						}
						case "bootstrap.loadAll": {
							const ctx = requireAuth(auth, req.token);
							return ledger.bootstrapLoadAll(ctx);
						}
						case "trades.create": {
							const ctx = requireAuth(auth, req.token);
							return ledger.createTrade(ctx, req.payload);
						}
						case "trades.update": {
							const ctx = requireAuth(auth, req.token);
							return ledger.updateTrade(ctx, req.payload);
						}
						case "trades.delete": {
							const ctx = requireAuth(auth, req.token);
							return ledger.deleteTrade(ctx, req.payload);
						}
						case "trades.importBulk": {
							const ctx = requireAuth(auth, req.token);
							return ledger.importBulkTrades(ctx, req.payload);
						}
						case "trades.clearAll": {
							const ctx = requireAuth(auth, req.token);
							return ledger.clearAllTrades(ctx);
						}
						case "remittances.create": {
							const ctx = requireAuth(auth, req.token);
							return ledger.createRemittance(ctx, req.payload);
						}
						case "remittances.update": {
							const ctx = requireAuth(auth, req.token);
							return ledger.updateRemittance(ctx, req.payload);
						}
						case "remittances.delete": {
							const ctx = requireAuth(auth, req.token);
							return ledger.deleteRemittance(ctx, req.payload);
						}
						case "remittances.setDocRef": {
							const ctx = requireAuth(auth, req.token);
							return ledger.setRemittanceDocRef(ctx, req.payload);
						}
						case "saleMeta.upsert": {
							const ctx = requireAuth(auth, req.token);
							return ledger.upsertSaleMeta(ctx, req.payload);
						}
						case "dividends.create": {
							const ctx = requireAuth(auth, req.token);
							return ledger.createDividend(ctx, req.payload);
						}
						case "dividends.update": {
							const ctx = requireAuth(auth, req.token);
							return ledger.updateDividend(ctx, req.payload);
						}
						case "dividends.delete": {
							const ctx = requireAuth(auth, req.token);
							return ledger.deleteDividend(ctx, req.payload);
						}
						case "dividends.importBulk": {
							const ctx = requireAuth(auth, req.token);
							return ledger.importBulkDividends(ctx, req.payload);
						}
						case "dividends.clearAll": {
							const ctx = requireAuth(auth, req.token);
							return ledger.clearAllDividends(ctx);
						}
						case "dividendRemits.create": {
							const ctx = requireAuth(auth, req.token);
							return ledger.createDividendRemit(ctx, req.payload);
						}
						case "dividendRemits.delete": {
							const ctx = requireAuth(auth, req.token);
							return ledger.deleteDividendRemit(ctx, req.payload);
						}
						case "dividendRemits.setDocRef": {
							const ctx = requireAuth(auth, req.token);
							return ledger.setDividendRemitDocRef(ctx, req.payload);
						}
						case "yearLocks.lock": {
							const ctx = requireAuth(auth, req.token);
							return ledger.lockYear(ctx, req.payload);
						}
						case "yearLocks.unlock": {
							const ctx = requireAuth(auth, req.token);
							return ledger.unlockYear(ctx, req.payload);
						}
						default: throw new ApiError("VALIDATION_ERROR", `Unknown action: ${req.action}`, { action: req.action });
					}
				};
				return {
					ok: true,
					data: dispatchProtected()
				};
			} catch (err) {
				if (err instanceof ApiError) return {
					ok: false,
					error: {
						code: err.code,
						message: err.message,
						...err.details ? { details: err.details } : {}
					}
				};
				return {
					ok: false,
					error: {
						code: "INTERNAL_ERROR",
						message: err instanceof Error && err.message ? err.message : "An unexpected internal error occurred"
					}
				};
			}
		};
	}
	//#endregion
	//#region gas-backend/src/sheetRepo.ts
	var DEFAULT_LOCK_TIMEOUT_MS = 1e4;
	var GasConfigProvider = class {
		getProperty(key) {
			return PropertiesService.getScriptProperties().getProperty(key);
		}
	};
	var GasLockProvider = class {
		withLock(fn, timeoutMs = DEFAULT_LOCK_TIMEOUT_MS) {
			const lock = LockService.getScriptLock();
			if (!lock.tryLock(timeoutMs)) throw new ApiError("LOCK_TIMEOUT", "Could not acquire script lock within timeout window. Please retry.");
			try {
				return fn();
			} finally {
				lock.releaseLock();
			}
		}
	};
	var GasCacheProvider = class {
		get(key) {
			return CacheService.getScriptCache().get(key);
		}
		put(key, value, ttlSeconds) {
			const clamped = Math.max(1, Math.min(21600, Math.floor(ttlSeconds)));
			CacheService.getScriptCache().put(key, value, clamped);
		}
		remove(key) {
			CacheService.getScriptCache().remove(key);
		}
		removeAll(keys) {
			if (keys.length === 0) return;
			CacheService.getScriptCache().removeAll(keys);
		}
	};
	var GasSheetStore = class {
		constructor(config = new GasConfigProvider(), spreadsheetId) {
			_defineProperty(this, "spreadsheet", null);
			_defineProperty(this, "config", void 0);
			_defineProperty(this, "explicitSpreadsheetId", void 0);
			this.config = config;
			this.explicitSpreadsheetId = spreadsheetId;
		}
		getSpreadsheet() {
			if (this.spreadsheet) return this.spreadsheet;
			const sheetId = this.explicitSpreadsheetId ?? this.config.getProperty("SHEET_ID");
			if (!sheetId || !sheetId.trim()) throw new ApiError("INTERNAL_ERROR", "Spreadsheet ID is not configured. Set SHEET_ID in Script Properties.");
			this.spreadsheet = SpreadsheetApp.openById(sheetId.trim());
			return this.spreadsheet;
		}
		getSheet(sheetName) {
			const sheet = this.getSpreadsheet().getSheetByName(sheetName);
			if (!sheet) throw new ApiError("INTERNAL_ERROR", `Sheet tab "${sheetName}" is missing. Run setupSheets() first.`);
			return sheet;
		}
		applyPlainTextFormat(sheet, sheetName, startRow, numRows) {
			if (numRows <= 0) return;
			const schema = SHEET_SCHEMAS[sheetName];
			for (const colIndex of schema.plainTextColumns) sheet.getRange(startRow, colIndex, numRows, 1).setNumberFormat("@");
		}
		getTimeZone() {
			try {
				return this.getSpreadsheet().getSpreadsheetTimeZone() || "Asia/Bangkok";
			} catch {
				return DEFAULT_TIME_ZONE;
			}
		}
		setupSheets() {
			const ss = this.getSpreadsheet();
			const created = [];
			const existing = [];
			for (const schema of ALL_SHEET_SCHEMAS) {
				let sheet = ss.getSheetByName(schema.name);
				if (!sheet) {
					sheet = ss.insertSheet(schema.name);
					created.push(schema.name);
				} else existing.push(schema.name);
				if (sheet.getLastRow() === 0) {
					sheet.getRange(1, 1, 1, schema.headers.length).setValues([[...schema.headers]]);
					sheet.setFrozenRows(1);
				}
				const dataRowCapacity = Math.max(sheet.getMaxRows(), 2) - 1;
				if (dataRowCapacity > 0) this.applyPlainTextFormat(sheet, schema.name, 2, dataRowCapacity);
			}
			return {
				created,
				existing
			};
		}
		readAllRows(sheetName) {
			const sheet = this.getSheet(sheetName);
			const lastRow = sheet.getLastRow();
			if (lastRow <= 1) return [];
			const colCount = SHEET_SCHEMAS[sheetName].headers.length;
			return sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
		}
		appendRows(sheetName, rows) {
			if (rows.length === 0) return;
			const sheet = this.getSheet(sheetName);
			const colCount = SHEET_SCHEMAS[sheetName].headers.length;
			const startRow = Math.max(sheet.getLastRow() + 1, 2);
			this.applyPlainTextFormat(sheet, sheetName, startRow, rows.length);
			sheet.getRange(startRow, 1, rows.length, colCount).setValues(rows);
		}
		updateRowAt(sheetName, dataRowIndex, row) {
			if (dataRowIndex < 0) throw new ApiError("INTERNAL_ERROR", `Invalid row index: ${dataRowIndex}`);
			const sheet = this.getSheet(sheetName);
			const colCount = SHEET_SCHEMAS[sheetName].headers.length;
			const sheetRow = dataRowIndex + 2;
			this.applyPlainTextFormat(sheet, sheetName, sheetRow, 1);
			sheet.getRange(sheetRow, 1, 1, colCount).setValues([row]);
		}
		deleteRowIndices(sheetName, dataRowIndices) {
			if (dataRowIndices.length === 0) return;
			const sheet = this.getSheet(sheetName);
			const sortedDesc = [...new Set(dataRowIndices)].sort((a, b) => b - a);
			for (const idx of sortedDesc) if (idx >= 0) sheet.deleteRow(idx + 2);
		}
		replaceAllRows(sheetName, rows) {
			const sheet = this.getSheet(sheetName);
			const colCount = SHEET_SCHEMAS[sheetName].headers.length;
			const existingLastRow = sheet.getLastRow();
			if (existingLastRow > 1) sheet.getRange(2, 1, existingLastRow - 1, colCount).clearContent();
			if (rows.length > 0) {
				this.applyPlainTextFormat(sheet, sheetName, 2, rows.length);
				sheet.getRange(2, 1, rows.length, colCount).setValues(rows);
			}
		}
	};
	//#endregion
	//#region gas-backend/src/index.ts
	function createGasRuntimeRouter() {
		const config = new GasConfigProvider();
		const store = new GasSheetStore(config);
		const lock = new GasLockProvider();
		return createApiRouter({
			auth: new AuthService({
				store,
				lock,
				cache: new GasCacheProvider(),
				crypto: new GasCryptoProvider(),
				config
			}),
			ledger: new LedgerService({
				store,
				lock
			})
		});
	}
	function doGet() {
		return HtmlService.createHtmlOutputFromFile("index").setTitle("Tax Management").addMetaTag("viewport", "width=device-width, initial-scale=1").setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
	}
	function api(requestJson) {
		return createGasRuntimeRouter()(requestJson);
	}
	function setupSheets() {
		return new GasSheetStore(new GasConfigProvider()).setupSheets();
	}
	//#endregion
	exports.api = api;
	exports.doGet = doGet;
	exports.setupSheets = setupSheets;
	return exports;
})({});
// ─── Top-level Google Apps Script Entry Functions ───────────────────────────
function doGet() {
	return __GasBackend.doGet();
}
function api(req) {
	return __GasBackend.api(req);
}
function setupSheets() {
	return __GasBackend.setupSheets();
}
