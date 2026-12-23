// Test modified tax rates to understand impact
// Let's manually calculate what happens if we increase Social Security rate from 6.2% to 7.0%

Decimal salary = 100000;
Decimal originalSSRate = 0.062;
Decimal modifiedSSRate = 0.070;

// Original calculation
Decimal originalSSTax = salary * originalSSRate;
Decimal modifiedSSTax = salary * modifiedSSRate;
Decimal difference = modifiedSSTax - originalSSTax;

System.debug('=== Tax Rate Modification Impact ===');
System.debug('Salary: $' + salary);
System.debug('Original SS Rate (6.2%): $' + originalSSTax);
System.debug('Modified SS Rate (7.0%): $' + modifiedSSTax);
System.debug('Annual Difference: $' + difference);
System.debug('Monthly Difference: $' + (difference/12).setScale(2));

// Test with different federal tax brackets
System.debug('\n=== Federal Tax Bracket Analysis ===');
// Current system: 22% bracket starts at $50,400 (2026)
// Let's see what happens if it started at $40,000 instead

Decimal income = 70000;
Decimal standardDeduction = 16100;
Decimal taxableIncome = income - standardDeduction; // $53,900

// Current brackets: 10% up to $12,400, 12% from $12,400 to $50,400, 22% from $50,400+
Decimal currentTax = (12400 * 0.10) + ((50400 - 12400) * 0.12) + ((taxableIncome - 50400) * 0.22);

// Modified brackets: 10% up to $12,400, 12% from $12,400 to $40,000, 22% from $40,000+
Decimal modifiedTax = (12400 * 0.10) + ((40000 - 12400) * 0.12) + ((taxableIncome - 40000) * 0.22);

System.debug('$70K salary with current brackets: $' + currentTax.setScale(2));
System.debug('$70K salary with modified brackets: $' + modifiedTax.setScale(2));
System.debug('Tax increase from bracket change: $' + (modifiedTax - currentTax).setScale(2));